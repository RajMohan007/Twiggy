"""Single structured error type shared by REST and MCP."""
from typing import Any


class ServiceError(Exception):
    """Business-rule failure. Rendered as {ok:false,error_code,message,...} by both transports."""

    def __init__(self, code: str, message: str, *, status: int = 400, **extra: Any) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.extra = extra

    def to_dict(self) -> dict[str, Any]:
        return {"ok": False, "error_code": self.code, "message": self.message, **self.extra}
