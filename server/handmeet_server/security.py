import re

from fastapi import HTTPException
from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .config import Config

_AUDIO_UPLOAD = re.compile(r"/api/import/[^/]+/audio")

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
}


class LocalOnlyMiddleware:
    """Rejects requests from other sites and oversized bodies.

    Listening on 127.0.0.1 is not enough: any website open in the same browser can
    send requests to localhost. The Host check stops DNS rebinding, the Origin check
    stops cross-site requests, and both also cover WebSocket handshakes.
    """

    def __init__(self, app: ASGIApp, config: Config) -> None:
        self.app = app
        self.config = config
        self.allowed_origins = {f"http://{host}" for host in config.allowed_hosts}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        if not self._is_local(headers):
            if scope["type"] == "websocket":
                await send({"type": "websocket.close", "code": 1008})
            else:
                response = JSONResponse({"detail": "Request rejected"}, status_code=403)
                await response(scope, receive, send)
            return

        if scope["type"] == "websocket":
            await self.app(scope, receive, send)
            return

        is_audio = scope["method"] == "PUT" and _AUDIO_UPLOAD.fullmatch(scope["path"])
        limit = self.config.max_audio_bytes if is_audio else self.config.max_body_bytes
        length = headers.get("content-length", "")
        if length.isdigit() and int(length) > limit:
            response = JSONResponse({"detail": "Request is too large"}, status_code=413)
            await response(scope, receive, send)
            return

        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                raise HTTPException(413, "Request is too large")
            return message

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                response_headers = MutableHeaders(scope=message)
                for name, value in SECURITY_HEADERS.items():
                    response_headers[name] = value
            await send(message)

        await self.app(scope, limited_receive, send_with_headers)

    def _is_local(self, headers: Headers) -> bool:
        if headers.get("host", "").lower() not in self.config.allowed_hosts:
            return False
        origin = headers.get("origin")
        if origin is None:
            # Browsers omit Origin on plain GETs but still say where they came from.
            return headers.get("sec-fetch-site") != "cross-site" or (
                headers.get("sec-fetch-mode") == "navigate"
            )
        return origin.lower() in self.allowed_origins
