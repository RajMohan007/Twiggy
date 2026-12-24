"""Password hashing and bearer JWTs. The same token authenticates REST and MCP."""
import time
from typing import Any

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext

from .config import get_settings
from .db import get_db

_pwd = CryptContext(schemes=["bcrypt"], deprecated="auto")
_bearer = HTTPBearer(auto_error=False)


def hash_password(p: str) -> str:
    return _pwd.hash(p)


def verify_password(p: str, h: str) -> bool:
    return _pwd.verify(p, h)


def create_token(user_id: str) -> str:
    s = get_settings()
    return jwt.encode({"sub": user_id, "exp": int(time.time()) + s.jwt_ttl_hours * 3600}, s.jwt_secret, s.jwt_algorithm)


async def user_from_token(token: str | None) -> dict[str, Any] | None:
    """Resolve a bearer token to a user document, or None when missing/invalid/unknown."""
    if not token:
        return None
    s = get_settings()
    try:
        sub = jwt.decode(token, s.jwt_secret, algorithms=[s.jwt_algorithm]).get("sub")
    except JWTError:
        return None
    return await get_db().users.find_one({"_id": sub}) if sub else None


async def current_user(creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> dict[str, Any]:
    user = await user_from_token(creds.credentials if creds else None)
    if user is None:
        raise HTTPException(401, "Missing or invalid bearer token", headers={"WWW-Authenticate": "Bearer"})
    return user
