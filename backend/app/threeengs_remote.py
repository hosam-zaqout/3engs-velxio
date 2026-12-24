"""3ENG.s — run the simulator outside Google Cloud without any Google key.

Code written by students is compiled on this machine, and a compiler can be
made to print any file it can read (`#include "/path/to/key.json"`). So a
server outside Google must not hold a service-account key: that key would open
the whole Firestore database.

Set THREEENGS_REMOTE to the URL of the site's `simGate` Cloud Function and:
  • ID tokens are verified here with Google's PUBLIC certificates;
  • quota and statistics go through simGate, authorised by the student's own
    ID token, so this server can act only for the user who is asking.
Without THREEENGS_REMOTE nothing changes (Cloud Run uses Firestore directly).
"""

from __future__ import annotations

import os
import threading

URL = os.environ.get("THREEENGS_REMOTE", "").strip()
ENABLED = bool(URL)
PROJECT = os.environ.get("THREEENGS_FIREBASE_PROJECT", "engs-website")

_local = threading.local()


def _session():
    """One HTTP session per thread (requests sessions are not thread-safe)."""
    s = getattr(_local, "session", None)
    if s is None:
        import requests

        s = requests.Session()
        try:  # honour the certificates' max-age instead of fetching every time
            from cachecontrol import CacheControl
            s = CacheControl(s)
        except ImportError:
            pass
        _local.session = s
    return s


def verify(token: str) -> dict:
    """Claims of a valid Firebase ID token of our project, or raise."""
    from google.auth.transport.requests import Request
    from google.oauth2 import id_token

    claims = id_token.verify_firebase_token(token, Request(session=_session()), audience=PROJECT)
    if not claims or claims.get("iss") != f"https://securetoken.google.com/{PROJECT}" or not claims.get("sub"):
        raise ValueError("not a token of this project")
    claims["uid"] = claims["sub"]
    claims["_token"] = token
    return claims


def call(token: str, op: str, **data) -> dict:
    import requests

    r = requests.post(URL, json={"op": op, **data}, timeout=10,
                      headers={"Authorization": f"Bearer {token}"})
    r.raise_for_status()
    return r.json()


def plan(token: str) -> tuple[int, int, bool, bool]:
    d = call(token, "plan")
    return int(d["used"]), int(d["limit"]), bool(d["pro"]), bool(d["admin"])


def count(token: str) -> int:
    return int(call(token, "count")["used"])


def consume(token: str) -> tuple[bool, int, int, bool]:
    d = call(token, "consume")
    return bool(d["ok"]), int(d["used"]), int(d["limit"]), bool(d["pro"])
