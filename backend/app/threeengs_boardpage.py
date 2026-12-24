"""3ENG.s — isolate the web pages that simulated boards serve.

/api/gateway/<client>/ answers with HTML written by whoever wrote the sketch,
and projects are shared between people. Served plainly it would run with the
simulator's own origin (its storage, service workers, the editor window).
`Content-Security-Policy: sandbox` without allow-same-origin gives the page an
origin of its own; its requests to the board are then cross-origin, so they
get CORS answers here. No cookies or credentials are involved.
"""

PREFIX = "/api/gateway/"
SANDBOX = b"sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads"
DROP = {b"service-worker-allowed", b"set-cookie", b"access-control-allow-origin",
        b"access-control-allow-credentials", b"access-control-expose-headers"}


class BoardPageMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith(PREFIX):
            return await self.app(scope, receive, send)

        req = dict(scope["headers"])
        if scope["method"] == "OPTIONS" and b"access-control-request-method" in req:
            headers = [
                (b"access-control-allow-origin", b"*"),
                (b"access-control-allow-methods", b"GET, POST, PUT, DELETE, PATCH, HEAD, OPTIONS"),
                (b"access-control-allow-headers", req.get(b"access-control-request-headers", b"*")),
                (b"access-control-max-age", b"600"),
                (b"content-length", b"0"),
            ]
            await send({"type": "http.response.start", "status": 204, "headers": headers})
            await send({"type": "http.response.body", "body": b""})
            return

        async def wrapped(msg):
            if msg["type"] == "http.response.start":
                headers = [h for h in msg.get("headers", []) if h[0].lower() not in DROP]
                headers += [
                    (b"content-security-policy", SANDBOX),
                    (b"access-control-allow-origin", b"*"),
                    (b"access-control-expose-headers", b"*"),
                ]
                msg = {**msg, "headers": headers}
            await send(msg)

        await self.app(scope, receive, wrapped)
