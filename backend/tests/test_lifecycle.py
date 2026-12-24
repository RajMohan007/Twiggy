import asyncio
from datetime import timedelta

from app.errors import ServiceError
from app.services import cart_service, order_service, simulator
from app.services.confirmation import now

import pytest


async def placed(db, make_user, find_dish):
    u = await make_user()
    d = await find_dish()
    await cart_service.add_item(db, u, d["id"])
    p = await order_service.preview(db, u)
    return u, (await order_service.place(db, u, p["confirmation_id"]))["order"]


async def test_lifecycle_runs_to_delivered_and_persists_history(db, make_user, find_dish):
    u, o = await placed(db, make_user, find_dish)
    for _ in range(30):
        await asyncio.sleep(0.01)
        await db.orders.update_many({"next_status_at": {"$ne": None}}, {"$set": {"next_status_at": now() - timedelta(seconds=1)}})
        await simulator.tick(db)
    t = (await order_service.track(db, u, o["id"]))["order"]
    assert [h["status"] for h in t["status_history"]] == ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
    assert t["eta_remaining_minutes"] == 0
    with pytest.raises(ServiceError) as e:
        await order_service.cancel(db, u, o["id"])
    assert e.value.code == "CANCEL_NOT_ALLOWED"


async def test_cancel_stops_simulator_and_late_cancel_fails(db, make_user, find_dish):
    u, o = await placed(db, make_user, find_dish)
    await order_service.cancel(db, u, o["id"])
    await db.orders.update_one({"_id": o["id"]}, {"$set": {"next_status_at": now() - timedelta(seconds=1)}})
    assert await simulator.tick(db) == 0
    assert (await order_service.track(db, u, o["id"]))["order"]["status"] == "CANCELLED"
    u2, o2 = await placed(db, make_user, find_dish)
    for _ in range(3):
        await db.orders.update_many({"status": {"$nin": ["CANCELLED", "DELIVERED"]}}, {"$set": {"next_status_at": now() - timedelta(seconds=1)}})
        await simulator.tick(db)
    with pytest.raises(ServiceError):
        await order_service.cancel(db, u2, o2["id"])


async def test_resume_after_restart(db, make_user, find_dish):
    """State is in Mongo: a fresh process just ticks and carries on from the persisted status."""
    u, o = await placed(db, make_user, find_dish)
    await db.orders.update_one({"_id": o["id"]}, {"$set": {"next_status_at": now() - timedelta(seconds=1)}})
    assert await simulator.tick(db) == 1
    assert (await order_service.track(db, u, o["id"]))["order"]["status"] == "ACCEPTED"
