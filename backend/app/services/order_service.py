"""Preview -> place -> track -> cancel. The place path is where the confirmation contract is enforced."""
import secrets
from datetime import timedelta
from typing import Any

from ..config import get_settings
from ..errors import ServiceError
from . import cart_service, confirmation
from .confirmation import now
from .guardrails import violation_error

TERMINAL = {"DELIVERED", "CANCELLED"}
FLOW = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
CANCELLABLE = {"PLACED", "ACCEPTED"}


def _aware(dt: Any) -> Any:
    return dt if dt.tzinfo else dt.replace(tzinfo=now().tzinfo)


async def _checked_cart(db: Any, user: dict[str, Any], budget: int | None = None) -> dict[str, Any]:
    """Cart view that has passed emptiness, open-restaurant and constraint checks (shared by preview and place)."""
    cv = await cart_service.view(db, user, budget)
    if not cv["items"]:
        raise ServiceError("CART_EMPTY", "The cart is empty. Add items before previewing an order.", status=409)
    if not cv["restaurant"]["is_open"]:
        raise ServiceError("RESTAURANT_CLOSED", f"{cv['restaurant']['name']} is closed; the order cannot be placed.", status=409)
    if cv["_unsafe"]:
        raise violation_error([(d, rs) for d, rs in cv["_unsafe"]])
    return cv


async def preview(db: Any, user: dict[str, Any], budget: int | None = None) -> dict[str, Any]:
    cv = await _checked_cart(db, user, budget)
    cnf = await confirmation.issue(db, user["_id"], cv["cart_hash"], cv["total"], cv["requires_high_value_ack"])
    out = cart_service.public(cv)
    out.update(confirmation_id=cnf["_id"], expires_at=cnf["expires_at"].isoformat(),
               delivery_address=(user.get("address") or {}).get("line"), delivery_city=(user.get("address") or {}).get("city"))
    return out


async def place(db: Any, user: dict[str, Any], confirmation_id: str, high_value_ack: bool = False) -> dict[str, Any]:
    s = get_settings()
    uid = user["_id"]
    cnf = await db.confirmations.find_one({"_id": confirmation_id, "user_id": uid})
    if not cnf:  # also covers another user's id: indistinguishable from a made-up one
        raise ServiceError("CONFIRMATION_INVALID", "Unknown confirmation id. Call preview_order and use the id it returns.", status=400)
    if cnf["used"]:
        prior = await db.orders.find_one({"confirmation_id": confirmation_id})
        raise ServiceError("ALREADY_USED", "This confirmation was already used to place an order.", status=409,
                           order_id=prior["_id"] if prior else None)
    if cnf.get("invalidated"):
        raise ServiceError("CART_CHANGED" if cnf["invalidated"] == "CART_CHANGED" else "CONFIRMATION_INVALID",
                           "The cart changed (or a newer preview was made) after this preview. Call preview_order again and re-confirm.",
                           status=409)
    if _aware(cnf["expires_at"]) <= now():
        raise ServiceError("CONFIRMATION_EXPIRED", "The confirmation expired. Call preview_order again and re-confirm.", status=409)
    cv = await _checked_cart(db, user)  # re-validates open status and every line against the CURRENT profile/session
    if cv["cart_hash"] != cnf["cart_hash"]:
        raise ServiceError("CART_CHANGED", "The cart no longer matches the previewed order. Preview again.", status=409)
    if cv["requires_high_value_ack"] and not high_value_ack:
        raise ServiceError("HIGH_VALUE_ACK_REQUIRED", f"Orders above ₹{s.high_value_threshold} need high_value_ack=true, set only "
                           "after the user explicitly re-confirms the total in plain words.", status=409, total=cv["total"])
    since = now() - timedelta(seconds=60)
    if await db.orders.count_documents({"user_id": uid, "placed_at": {"$gte": since}}) >= s.place_order_per_minute:
        raise ServiceError("RATE_LIMITED", "Too many orders in the last minute. Try again shortly.", status=429)
    dup = await db.orders.find_one({"user_id": uid, "cart_hash": cv["cart_hash"],
                                    "placed_at": {"$gte": now() - timedelta(seconds=s.duplicate_order_window_seconds)}})
    if dup:
        raise ServiceError("DUPLICATE_ORDER", "An identical order was just placed.", status=409, order_id=dup["_id"])
    claimed = await db.confirmations.find_one_and_update(  # atomic: exactly one caller wins
        {"_id": confirmation_id, "user_id": uid, "used": False, "invalidated": None, "expires_at": {"$gt": now()}},
        {"$set": {"used": True, "used_at": now()}})
    if not claimed:
        raise ServiceError("ALREADY_USED", "This confirmation was already used.", status=409)
    steps = s.step_seconds
    t = now()
    order = {"_id": "ord_" + secrets.token_hex(6), "user_id": uid, "restaurant": cv["restaurant"], "items": cv["items"],
             "subtotal": cv["subtotal"], "delivery_fee": cv["delivery_fee"], "total": cv["total"], "eta_minutes": cv["eta_minutes"],
             "delivery_address": user.get("address"), "status": "PLACED", "status_history": [{"status": "PLACED", "at": t}],
             "confirmation_id": confirmation_id, "cart_hash": cv["cart_hash"], "placed_at": t,
             "next_status_at": t + timedelta(seconds=steps[0] / s.sim_speed)}
    try:
        await db.orders.insert_one(order)
    except Exception:
        await db.confirmations.update_one({"_id": confirmation_id}, {"$set": {"used": False}})
        raise
    cart = await db.carts.find_one({"user_id": uid}) or {"user_id": uid, "session": {}}
    cart.update(items=[], restaurant_id=None)
    await db.carts.replace_one({"user_id": uid}, {**cart, "_id": uid}, upsert=True)
    return {"ok": True, "order": order_view(order)}


def order_view(o: dict[str, Any]) -> dict[str, Any]:
    s = get_settings()
    elapsed_min = (now() - _aware(o["placed_at"])).total_seconds() * s.sim_speed / 60
    remaining = 0 if o["status"] in TERMINAL else max(0, round(o["eta_minutes"] - elapsed_min))
    return {"id": o["_id"], "status": o["status"], "restaurant": o["restaurant"], "items": o["items"], "total": o["total"],
            "eta_minutes": o["eta_minutes"], "eta_remaining_minutes": remaining, "delivery_address": o["delivery_address"],
            "placed_at": _aware(o["placed_at"]).isoformat(),
            "status_history": [{"status": h["status"], "at": _aware(h["at"]).isoformat()} for h in o["status_history"]]}


async def get_order(db: Any, user_id: str, order_id: str) -> dict[str, Any]:
    o = await db.orders.find_one({"_id": order_id, "user_id": user_id})
    if not o:
        raise ServiceError("ORDER_NOT_FOUND", f"No order {order_id}", status=404)
    return o


async def track(db: Any, user: dict[str, Any], order_id: str) -> dict[str, Any]:
    return {"ok": True, "order": order_view(await get_order(db, user["_id"], order_id))}


async def list_orders(db: Any, user_id: str) -> list[dict[str, Any]]:
    return [order_view(o) for o in await db.orders.find({"user_id": user_id}).sort("placed_at", -1).to_list(100)]


async def cancel(db: Any, user: dict[str, Any], order_id: str) -> dict[str, Any]:
    o = await get_order(db, user["_id"], order_id)
    t = now()
    done = await db.orders.find_one_and_update(
        {"_id": order_id, "user_id": user["_id"], "status": {"$in": list(CANCELLABLE)}},
        {"$set": {"status": "CANCELLED", "next_status_at": None}, "$push": {"status_history": {"status": "CANCELLED", "at": t}}})
    if not done:
        raise ServiceError("CANCEL_NOT_ALLOWED", f"Order is {o['status']}; cancellation is only possible while PLACED or ACCEPTED.", status=409)
    return {"ok": True, "order": order_view(await get_order(db, user["_id"], order_id))}
