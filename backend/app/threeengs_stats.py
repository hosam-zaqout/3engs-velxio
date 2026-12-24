"""3ENG.s — usage statistics for the simulator (added on top of Velxio, AGPL-3.0).

Every event is written in a background thread and never blocks or breaks a
request:
  • sim_events/{auto}          one document per event (who, what, board, example, time)
  • stats_daily/{YYYY-MM-DD}   counters: sim.<kind>, sim_board.<board>, sim_ex.<example>
  • sim_users/{uid}            per-user totals (all time) + last activity

Kinds: new (a real build started), ok / fail (that build finished),
cache (served from the compile cache), dedup (joined an identical running
build), quota (refused: weekly limit), login (refused: not signed in),
localnet (3ENG Gateway connected), hotspot (a sketch opened an access point).
"""

from __future__ import annotations

import datetime as _dt
import re
import threading

_JOBS: dict[str, dict] = {}          # job_id -> who/board/example of a running build
_lock = threading.Lock()


def _key(s: str | None) -> str:
    """Firestore field-path-safe key."""
    return re.sub(r"[^A-Za-z0-9_-]", "_", str(s or "none"))[:60] or "none"


def _write(kind: str, who: dict | None, extra: dict) -> None:
    try:
        from app import threeengs_remote as remote
        if remote.ENABLED:  # no Google key here: the site's function writes it
            token = (who or {}).get("token")
            if token:       # "login" refusals have no user, so they are not logged
                remote.call(token, "log", kind=kind, extra={k: v for k, v in extra.items() if v is not None})
            return
        from google.cloud import firestore as gfs
        from app.threeengs_gate import _firestore

        db = _firestore()
        # نفس يوم عدّاد الموقع (توقيت فلسطين تقريباً، UTC+2)
        day = (_dt.datetime.utcnow() + _dt.timedelta(hours=2)).strftime("%Y-%m-%d")
        who = who or {}
        doc = {"kind": kind, "at": gfs.SERVER_TIMESTAMP, "day": day,
               "uid": who.get("uid") or "", "email": who.get("email") or "",
               "name": who.get("name") or "", "admin": bool(who.get("admin"))}
        doc.update({k: v for k, v in extra.items() if v is not None})
        db.collection("sim_events").add(doc)
        inc = gfs.Increment(1)
        daily = {"day": day, "sim": {kind: inc}}
        if extra.get("board") and kind in ("new", "cache", "dedup"):
            daily["sim_board"] = {_key(extra["board"]): inc}
        if extra.get("example") and kind in ("new", "cache", "dedup"):
            daily["sim_ex"] = {_key(extra["example"]): inc}
        db.collection("stats_daily").document(day).set(daily, merge=True)
        if who.get("uid"):
            db.collection("sim_users").document(who["uid"]).set({
                "email": who.get("email") or "", "name": who.get("name") or "",
                "admin": bool(who.get("admin")), "lastAt": gfs.SERVER_TIMESTAMP,
                "lastKind": kind, "total": {kind: inc},
            }, merge=True)
    except Exception as e:  # statistics must never break the simulator
        print("[3engs-stats] write failed:", repr(e))


def log(kind: str, who: dict | None = None, **extra) -> None:
    threading.Thread(target=_write, args=(kind, who, extra), daemon=True).start()


def who_of(http_request) -> dict | None:
    info = http_request.scope.get("threeengs") if http_request is not None else None
    return info.get("who") if isinstance(info, dict) else None


def note_start(http_request, request, kind: str, job_id: str | None = None) -> None:
    """Called by /api/compile/start: kind = cache | dedup | new."""
    who = who_of(http_request)
    board = getattr(request, "board_fqbn", None)
    example = getattr(request, "example_id", None)
    if kind == "new" and job_id:
        with _lock:
            _JOBS[job_id] = {"who": who, "board": board, "example": example}
    log(kind, who, board=board, example=example)


def note_done(job_id: str, success: bool, duration_ms: int | None = None, error_kind: str | None = None) -> None:
    with _lock:
        j = _JOBS.pop(job_id, None) or {}
    log("ok" if success else "fail", j.get("who"), board=j.get("board"), example=j.get("example"),
        ms=duration_ms, error=None if success else (error_kind or "error"))
