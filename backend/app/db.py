"""Mongo connection (Motor, or in-memory mongomock for dev/tests) and indexes."""
from typing import Any

from .config import get_settings

_client: Any = None
_db: Any = None


def get_db() -> Any:
    global _client, _db
    if _db is None:
        s = get_settings()
        if s.mongo_url.startswith("mongomock"):
            from mongomock_motor import AsyncMongoMockClient

            _client = AsyncMongoMockClient()
        else:
            from motor.motor_asyncio import AsyncIOMotorClient

            _client = AsyncIOMotorClient(s.mongo_url, tz_aware=True)
        _db = _client[s.mongo_db]
    return _db


def reset_db() -> None:
    """Drop the cached handle (tests build a fresh in-memory DB per test)."""
    global _client, _db
    _client = None
    _db = None


async def ensure_indexes(db: Any) -> None:
    await db.restaurants.create_index("city")
    await db.restaurants.create_index("cuisine")
    await db.restaurants.create_index("is_open")
    await db.dishes.create_index("restaurant_id")
    await db.dishes.create_index("veg_type")
    await db.dishes.create_index("jain_friendly")
    await db.dishes.create_index("price")
    await db.dishes.create_index("allergens")
    await db.users.create_index("email", unique=True)
    await db.orders.create_index("user_id")
    await db.orders.create_index("status")
    await db.carts.create_index("user_id", unique=True)
    await db.confirmations.create_index("user_id")
    await db.conversations.create_index("user_id")
