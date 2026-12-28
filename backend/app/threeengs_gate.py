"""3ENG.s gate — Firebase sign-in + weekly compile quota.

Added by 3ENG.s (www.3engs.com) on top of Velxio (AGPL-3.0).
Every compile-type request must carry `Authorization: Bearer <Firebase ID token>`
issued for the `engs-website` Firebase project. Each user gets a weekly quota
by plan: free / student / pro. The plan is read from `entitlements/{uid}`
(written only by the site's backend): toolsPro (lifetime) or proUntil -> pro,
studentUntil -> student. The weekly limits come from `site_config/plans`
(freeWeekly / studentWeekly / proWeekly, cached 5 minutes), falling back to
THREEENGS_FREE_WEEKLY / THREEENGS_STUDENT_WEEKLY / THREEENGS_PRO_WEEKLY.
Usage is stored in Firestore `sim_usage/{uid}`.

A build served from the artifact cache (identical sources already compiled,
e.g. an unmodified gallery example) is free: /api/compile/start reads the
pre-check from request.scope["threeengs"], marks cache/dedup hits as free,
and refuses only NEW builds once the quota is used up. Visitors without an
account (X-3engs-Guest) get those cached builds and nothing else. Site admins
(THREEENGS_ADMIN_EMAILS or users/{uid}.role == "admin", verified e-mail) are
never counted.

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

from app import threeengs_remote as remote

PROJECT = os.environ.get("THREEENGS_FIREBASE_PROJECT", "engs-website")
FREE = int(os.environ.get("THREEENGS_FREE_WEEKLY", "20"))
PRO = int(os.environ.get("THREEENGS_PRO_WEEKLY", "200"))
STUDENT = int(os.environ.get("THREEENGS_STUDENT_WEEKLY", "40"))
ENABLED = os.environ.get("THREEENGS_GATE", "1") != "0"
ADMIN_EMAILS = {e.strip().lower() for e in os.environ.get(
    "THREEENGS_ADMIN_EMAILS", "hosam2564491@gmail.com,info@3engs.com").split(",") if e.strip()}
# The async compile route that knows about cache hits (see compile.py).
SMART = "/api/compile/start"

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
    if remote.ENABLED:
        return remote.verify(token)
    from firebase_admin import auth

    _firestore()  # make sure the app is initialised
    return auth.verify_id_token(token)


_cfg = {"at": 0.0, "limits": None}


def _limits() -> dict:
    """Weekly limits per plan from site_config/plans (cached 5 min)."""
    import time
    now = time.time()
    if _cfg["limits"] is None or now - _cfg["at"] > 300:
        lim = {"free": FREE, "student": STUDENT, "pro": PRO}
        try:
            snap = _firestore().collection("site_config").document("plans").get()
            d = snap.to_dict() if snap.exists else {}
            for k, f in (("free", "freeWeekly"), ("student", "studentWeekly"), ("pro", "proWeekly")):
                v = d.get(f)
                if isinstance(v, (int, float)) and v >= 0:
                    lim[k] = int(v)
        except Exception:
            pass
        _cfg.update(at=now, limits=lim)
    return _cfg["limits"]


def _tier(ent) -> str:
    """free / student / pro from an entitlements snapshot."""
    if not ent.exists:
        return "free"
    e = ent.to_dict() or {}
    now = _dt.datetime.now(_dt.timezone.utc)

    def alive(v):
        try:
            return v is not None and v > now
        except TypeError:
            return False

    if e.get("toolsPro") is True or alive(e.get("proUntil")):
        return "pro"
    if alive(e.get("studentUntil")):
        return "student"
    return "free"


def _week_key(now: _dt.datetime | None = None) -> str:
    y, w, _ = (now or _dt.datetime.utcnow()).isocalendar()
    return f"{y}-W{w:02d}"


def _plan(uid: str, claims: dict) -> tuple[int, int, bool, bool]:
    """(used, limit, pro, admin) for this week, without counting anything."""
    if remote.ENABLED:
        return remote.plan(claims["_token"])
    db = _firestore()
    admin = False
    if claims.get("email_verified"):
        if str(claims.get("email", "")).lower() in ADMIN_EMAILS:
            admin = True
        else:
            u = db.collection("users").document(uid).get()
            admin = bool(u.exists and (u.to_dict() or {}).get("role") == "admin")
    tier = _tier(db.collection("entitlements").document(uid).get())
    pro = tier == "pro"
    snap = db.collection("sim_usage").document(uid).get()
    d = snap.to_dict() if snap.exists else {}
    used = int(d.get("count", 0)) if d.get("week") == _week_key() else 0
    return used, _limits()[tier], pro, admin


def _count(uid: str, pro: bool, token: str = "") -> int:
    """Count one real build (no limit check — the route already enforced it)."""
    if remote.ENABLED:
        return remote.count(token)
    from google.cloud import firestore as gfs

    db = _firestore()
    ref = db.collection("sim_usage").document(uid)
    week = _week_key()

    @gfs.transactional
    def txn(tx):
        snap = ref.get(transaction=tx)
        d = snap.to_dict() if snap.exists else {}
        used = int(d.get("count", 0)) if d.get("week") == week else 0
        tx.set(ref, {"week": week, "count": used + 1, "pro": pro,
                     "updatedAt": gfs.SERVER_TIMESTAMP}, merge=True)
        return used + 1

    return txn(db.transaction())


def quota_refusal(info: dict):
    """402 body for a NEW build once the weekly quota is used up (called by the route)."""
    from app import threeengs_stats
    if info.get("guest"):
        threeengs_stats.log("login")
        return _deny(401, "login", "أنشئ حساباً مجانياً لتشغيل كودك", "Create a free account to run your own code")
    threeengs_stats.log("quota", info.get("who"))
    return _deny(402, "quota", f"وصلت إلى حد {info['limit']} ترجمة هذا الأسبوع",
                 f"You reached the limit of {info['limit']} compiles this week",
                 used=info["used"], limit=info["limit"], pro=info["pro"])


def _consume(uid: str, token: str = "") -> tuple[bool, int, int, bool]:
    """Atomically count one compile. Returns (allowed, used, limit, pro)."""
    if remote.ENABLED:
        return remote.consume(token)
    from google.cloud import firestore as gfs

    db = _firestore()
    tier = _tier(db.collection("entitlements").document(uid).get())
    pro = tier == "pro"
    limit = _limits()[tier]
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
            if path.rstrip("/") == SMART and request.headers.get("x-3engs-guest") == "1":
                # No account: ready builds only (cache hits). "over" makes the
                # route refuse every new build, so a guest never costs a compile.
                request.scope["threeengs"] = {"guest": True, "over": True, "free": False}
                return await call_next(request)
            if signed and request.headers.get("x-3engs-guest") == "1":
                # Opening an example asks for its libraries. Its ready build does not
                # need them, so answer "fine" and install nothing: a refusal here made
                # the page ask visitors to sign in before they pressed Run.
                return JSONResponse({"success": True})
            from app import threeengs_stats
            threeengs_stats.log("login")
            return _deny(401, "login", "سجّل الدخول إلى 3ENG.s أولاً", "Please sign in to 3ENG.s first")
        try:
            claims = _verify(hdr[7:].strip())
        except Exception:
            return _deny(401, "login", "انتهت الجلسة، أعد تسجيل الدخول", "Session expired, please sign in again")
        uid = claims.get("uid") or claims.get("sub")

        if metered and path.rstrip("/") == SMART:
            import asyncio
            try:
                used, limit, pro, admin = await asyncio.to_thread(_plan, uid, claims)
            except Exception as e:
                print("[3engs-gate] quota error:", repr(e))
                return _deny(503, "quota_error", "تعذّر التحقق من الرصيد، حاول بعد قليل", "Could not check your quota, try again shortly")
            info = {"used": used, "limit": limit, "pro": pro, "admin": admin,
                    "over": (not admin) and used >= limit, "free": False,
                    "who": {"uid": uid, "email": claims.get("email") or "", "name": claims.get("name") or "", "admin": admin,
                            "token": claims.get("_token", "")}}
            request.scope["threeengs"] = info
            resp = await call_next(request)
            if resp.status_code == 200 and not info["free"] and not admin:
                try:
                    used = await asyncio.to_thread(_count, uid, pro, claims.get("_token", ""))
                except Exception as e:
                    print("[3engs-gate] count error:", repr(e))
            if resp.status_code in (200, 402):
                resp.headers["X-3engs-Quota"] = json.dumps({"used": used, "limit": limit, "pro": pro})
            return resp
        if metered:
            try:
                ok, used, limit, pro = _consume(uid, claims.get("_token", ""))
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
