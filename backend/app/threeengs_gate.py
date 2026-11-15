"""3ENG.s gate — Firebase sign-in + weekly compile quota.

Added by 3ENG.s (www.3engs.com) on top of Velxio (AGPL-3.0).
Every compile-type request must carry `Authorization: Bearer <Firebase ID token>`
issued for the `engs-website` Firebase project. Each user gets a weekly quota
(free: THREEENGS_FREE_WEEKLY, subscribers to "Advanced Tools": THREEENGS_PRO_WEEKLY).
Usage is stored in Firestore `sim_usage/{uid}`; the subscription flag is read
from `entitlements/{uid}.toolsPro` (written only by the site's payment backend).

Set THREEENGS_GATE=0 to disable (local development).
"""

from __future__ import annotations

import datetime as _dt
import json
import os
import threading

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

PROJECT = os.environ.get("THREEENGS_FIREBASE_PROJECT", "engs-website")
FREE = int(os.environ.get("THREEENGS_FREE_WEEKLY", "20"))
PRO = int(os.environ.get("THREEENGS_PRO_WEEKLY", "200"))
ENABLED = os.environ.get("THREEENGS_GATE", "1") != "0"

# Requests that cost CPU and therefore count against the quota.
METERED = ("/api/compile/start", "/api/compile/", "/api/compile-chip/", "/api/compile-rom/")
# Requests that need a signed-in user but do not count.
SIGNED_IN = ("/api/libraries/install",)

_lock = threading.Lock()
_db = None


def _firestore():
    global _db
    with _lock:
        if _db is None:
            import firebase_admin
            from firebase_admin import firestore

            if not firebase_admin._apps:
                firebase_admin.initialize_app(options={"projectId": PROJECT})
            _db = firestore.client()
    return _db


def _verify(token: str) -> dict:
    from firebase_admin import auth

    _firestore()  # make sure the app is initialised
    return auth.verify_id_token(token)


def _week_key(now: _dt.datetime | None = None) -> str:
    y, w, _ = (now or _dt.datetime.utcnow()).isocalendar()
    return f"{y}-W{w:02d}"


def _consume(uid: str) -> tuple[bool, int, int, bool]:
    """Atomically count one compile. Returns (allowed, used, limit, pro)."""
    from google.cloud import firestore as gfs

    db = _firestore()
    ent = db.collection("entitlements").document(uid).get()
    pro = bool(ent.exists and (ent.to_dict() or {}).get("toolsPro") is True)
    limit = PRO if pro else FREE
    ref = db.collection("sim_usage").document(uid)
    week = _week_key()

    @gfs.transactional
    def txn(tx):
        snap = ref.get(transaction=tx)
        d = snap.to_dict() if snap.exists else {}
        used = int(d.get("count", 0)) if d.get("week") == week else 0
        if used >= limit:
            return False, used
        tx.set(ref, {"week": week, "count": used + 1, "pro": pro,
                     "updatedAt": gfs.SERVER_TIMESTAMP}, merge=True)
        return True, used + 1

    ok, used = txn(db.transaction())
    return ok, used, limit, pro


def _deny(status: int, code: str, msg_ar: str, msg_en: str, **extra):
    body = {"detail": f"{msg_ar} — {msg_en}", "threeengs": {"code": code, **extra}}
    return JSONResponse(body, status_code=status)


class ThreeEngsGate(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if not ENABLED or request.method != "POST":
            return await call_next(request)
        metered = any(path == p or path.rstrip("/") == p.rstrip("/") for p in METERED)
        signed = any(path.startswith(p) for p in SIGNED_IN)
        if not (metered or signed):
            return await call_next(request)

        hdr = request.headers.get("authorization", "")
        if not hdr.lower().startswith("bearer "):
            return _deny(401, "login", "سجّل الدخول إلى 3ENG.s أولاً", "Please sign in to 3ENG.s first")
        try:
            claims = _verify(hdr[7:].strip())
        except Exception:
            return _deny(401, "login", "انتهت الجلسة، أعد تسجيل الدخول", "Session expired, please sign in again")
        uid = claims.get("uid") or claims.get("sub")

        if metered:
            try:
                ok, used, limit, pro = _consume(uid)
            except Exception as e:  # Firestore outage must not open the gate silently
                print("[3engs-gate] quota error:", repr(e))
                return _deny(503, "quota_error", "تعذّر التحقق من الرصيد، حاول بعد قليل", "Could not check your quota, try again shortly")
            if not ok:
                return _deny(402, "quota", f"وصلت إلى حد {limit} ترجمة هذا الأسبوع",
                             f"You reached the limit of {limit} compiles this week",
                             used=used, limit=limit, pro=pro)
            resp = await call_next(request)
            resp.headers["X-3engs-Quota"] = json.dumps({"used": used, "limit": limit, "pro": pro})
            return resp
        return await call_next(request)
