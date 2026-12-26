"""Server-minted confirmation ids. The LLM can only echo an id; it can never create, edit or skip one."""
import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from ..config import get_settings


def now() -> datetime:
    return datetime.now(timezone.utc)


def cart_hash(restaurant_id: str | None, lines: list[dict[str, Any]]) -> str:
    """Hash of restaurant + (dish, qty, unit price) so any content or price change breaks the match."""
    canon = [restaurant_id, sorted((ln["dish_id"], ln["quantity"], ln["unit_price"]) for ln in lines)]
    return hashlib.sha256(json.dumps(canon).encode()).hexdigest()


async def issue(db: Any, user_id: str, chash: str, total: int, requires_ack: bool, budget: int | None = None,
                requires_budget_ack: bool = False) -> dict[str, Any]:
    await invalidate_for_user(db, user_id, "SUPERSEDED")
    doc = {"_id": "cnf_" + secrets.token_urlsafe(18), "user_id": user_id, "cart_hash": chash, "total": total,
           "requires_high_value_ack": requires_ack, "budget": budget, "requires_budget_ack": requires_budget_ack, "used": False, "invalidated": None,
           "created_at": now(), "expires_at": now() + timedelta(seconds=get_settings().confirmation_ttl_seconds)}
    await db.confirmations.insert_one(doc)
    return doc


async def invalidate_for_user(db: Any, user_id: str, reason: str = "CART_CHANGED") -> None:
    """Called on every cart mutation: earlier previews can no longer be placed."""
    await db.confirmations.update_many({"user_id": user_id, "used": False, "invalidated": None},
                                       {"$set": {"invalidated": reason}})
