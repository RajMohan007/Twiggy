"""Per-request bearer auth for /mcp. The user rides a ContextVar: no global state, so concurrent users cannot leak."""
import json
from contextvars import ContextVar
from typing import Any

from ..security import user_from_token

current_user_ctx: ContextVar[dict[str, Any] | None] = ContextVar("twiggy_mcp_user", default=None)


class BearerAuthASGI:
    def __init__(self, app: Any) -> None:
        self.app = app

    async def __call__(self, scope: Any, receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        auth = dict(scope["headers"]).get(b"authorization", b"").decode()
        token = auth[7:].strip() if auth.lower().startswith("bearer ") else None
        user = await user_from_token(token)
        if user is None:
            body = json.dumps({"error": "unauthorized", "message": "Missing or invalid bearer token"}).encode()
            await send({"type": "http.response.start", "status": 401, "headers": [
                (b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()),
                (b"www-authenticate", b'Bearer realm="twiggy-mcp"')]})
            await send({"type": "http.response.body", "body": body})
            return
        tok = current_user_ctx.set(user)
        try:
            await self.app(scope, receive, send)
        finally:
            current_user_ctx.reset(tok)
