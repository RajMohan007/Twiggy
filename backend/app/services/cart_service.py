"""Cart operations. Prices always come from the DB; every mutation re-runs the guardrails."""
from typing import Any

from ..config import get_settings
from ..errors import ServiceError
from . import confirmation
from .guardrails import Constraints, build_constraints, budget_status, require_known_allergens, violation_error
from .search import dish_view, user_location
from .eta import eta_minutes, haversine_km


STRICTNESS = {"eggetarian": 1, "veg": 2, "jain": 3}


async def _cart_doc(db: Any, user_id: str) -> dict[str, Any]:
    return await db.carts.find_one({"user_id": user_id}) or {"user_id": user_id, "restaurant_id": None, "items": [],
                                                              "session": {"allergens": [], "diet": None}}


async def _save(db: Any, cart: dict[str, Any]) -> None:
    cart["updated_at"] = confirmation.now()
    cart["_id"] = cart.get("_id") or cart["user_id"]
    await db.carts.replace_one({"user_id": cart["user_id"]}, cart, upsert=True)
    await confirmation.invalidate_for_user(db, cart["user_id"])


def check_delivery_city(user: dict[str, Any], rest: dict[str, Any]) -> None:
    """Restaurants deliver only within their own city: a dish id from another city is refused, not silently accepted."""
    ucity = (user.get("address") or {}).get("city") or ""
    if rest["city"].lower() != ucity.lower():
        raise ServiceError("OUT_OF_DELIVERY_AREA", f"{rest['name']} is in {rest['city']} and cannot deliver to {ucity or 'your address'}. "
                           "Search restaurants in the user's city instead.", status=409, restaurant_city=rest["city"], user_city=ucity)


def session_constraints(user: dict[str, Any], cart: dict[str, Any]) -> Constraints:
    return build_constraints(user, session=cart.get("session"))


async def view(db: Any, user: dict[str, Any], budget: int | None = None) -> dict[str, Any]:
    """Cart with server-side totals, ETA, live safety re-check and warnings."""
    s = get_settings()
    cart = await _cart_doc(db, user["_id"])
    c = session_constraints(user, cart)
    budget = budget or user.get("default_budget") or s.default_budget
    out: dict[str, Any] = {"ok": True, "restaurant": None, "items": [], "subtotal": 0, "delivery_fee": 0, "total": 0,
                           "eta_minutes": None, "warnings": [], "requires_high_value_ack": False, "requires_budget_ack": False, "cart_hash": None,
                           "session_constraints": {"allergens": sorted(c.allergens), "diets": c.diets}, "budget": budget}
    if not cart["items"]:
        return out
    r = await db.restaurants.find_one({"_id": cart["restaurant_id"]})
    dishes = {d["_id"]: d for d in await db.dishes.find({"_id": {"$in": [i["dish_id"] for i in cart["items"]]}}).to_list(None)}
    lines, unsafe = [], []
    for it in cart["items"]:
        d = dishes[it["dish_id"]]
        reasons = c.reasons(d)
        if reasons:
            unsafe.append((d, reasons))
        lines.append({"dish_id": d["id"], "name": d["name"], "quantity": it["quantity"], "unit_price": d["price"],
                      "line_total": d["price"] * it["quantity"], "prep_minutes": d["prep_minutes"],
                      "veg_type": d["veg_type"], "allergens": d["allergens"], "spice_level": d["spice_level"]})
    ulat, ulng, _ = user_location(user)
    km = haversine_km(ulat, ulng, r["lat"], r["lng"])
    subtotal = sum(ln["line_total"] for ln in lines)
    total = subtotal + s.delivery_fee
    out.update(restaurant={"id": r["id"], "name": r["name"], "is_open": r["is_open"], "city": r["city"]}, items=lines, subtotal=subtotal,
               delivery_fee=s.delivery_fee, total=total, eta_minutes=eta_minutes(max(ln["prep_minutes"] for ln in lines), km),
               requires_high_value_ack=total > s.high_value_threshold, cart_hash=confirmation.cart_hash(r["id"], lines))
    bs = budget_status(total, budget)
    out["requires_budget_ack"] = bs["over_budget"]
    if bs["over_budget"]:
        out["warnings"].append({"code": "OVER_BUDGET", "message": f"Total ₹{total} is ₹{bs['over_by']} over the budget of ₹{budget}."})
    if out["requires_high_value_ack"]:
        out["warnings"].append({"code": "HIGH_VALUE", "message": f"Total above ₹{s.high_value_threshold}: needs an extra explicit confirmation."})
    if not r["is_open"]:
        out["warnings"].append({"code": "RESTAURANT_CLOSED", "message": f"{r['name']} is closed."})
    if unsafe:
        out["warnings"].append({"code": "UNSAFE_ITEMS", "message": "Cart has items violating your constraints: "
                                + ", ".join(d["name"] for d, _ in unsafe)})
    out["_unsafe"] = unsafe
    return out


def public(v: dict[str, Any]) -> dict[str, Any]:
    return {k: x for k, x in v.items() if not k.startswith("_")}


async def _suggestions(db: Any, rid: str, bad: dict[str, Any], c: Constraints, user: dict[str, Any]) -> list[dict[str, Any]]:
    r = await db.restaurants.find_one({"_id": rid})
    ulat, ulng, _ = user_location(user)
    km = haversine_km(ulat, ulng, r["lat"], r["lng"])
    first = bad["name"].split()[0].lower()
    pool = [d for d in await db.dishes.find({"restaurant_id": rid}).to_list(None) if c.safe(d) and d["id"] != bad["id"]]
    pool.sort(key=lambda d: (first not in d["name"].lower(), abs(d["price"] - bad["price"]), -d["rating"]))
    return [dish_view(d, c, km) for d in pool[:3]]


async def add_item(db: Any, user: dict[str, Any], dish_id: str, quantity: int = 1,
                   extra_exclude_allergens: list[str] | None = None, extra_diet: str | None = None) -> dict[str, Any]:
    s = get_settings()
    if not isinstance(quantity, int) or not 1 <= quantity <= s.max_line_quantity:
        raise ServiceError("INVALID_QUANTITY", f"quantity must be between 1 and {s.max_line_quantity}", status=422)
    cart = await _cart_doc(db, user["_id"])
    # Sticky session constraints are stored even if this add is then refused (they only ever tighten).
    sess = cart.setdefault("session", {"allergens": [], "diet": None})
    sess["allergens"] = sorted(set(sess.get("allergens", [])) | require_known_allergens(extra_exclude_allergens or []))
    c = build_constraints(user, extra_diet=extra_diet, session=sess)
    if extra_diet in STRICTNESS and (sess.get("diet") is None or STRICTNESS[extra_diet] > STRICTNESS[sess["diet"]]):
        sess["diet"] = extra_diet  # chat-stated diets only ever tighten
    dish = await db.dishes.find_one({"_id": dish_id})
    if not dish:
        raise ServiceError("UNKNOWN_DISH", f"No dish with id {dish_id}. Use ids returned by search_restaurants/get_menu.", status=404)
    rest = await db.restaurants.find_one({"_id": dish["restaurant_id"]})
    check_delivery_city(user, rest)
    if not rest["is_open"]:
        raise ServiceError("RESTAURANT_CLOSED", f"{rest['name']} is closed right now and cannot take orders.", status=409)
    reasons = c.reasons(dish)
    if reasons:
        await _save(db, cart)
        raise violation_error([(dish, reasons)], await _suggestions(db, rest["id"], dish, c, user))
    if cart["items"] and cart["restaurant_id"] != rest["id"]:
        raise ServiceError("CART_RESTAURANT_CONFLICT", "Your cart has items from another restaurant. Clear the cart first "
                           "(clear_cart) if the user wants to switch restaurants.", status=409, current_restaurant_id=cart["restaurant_id"])
    existing = next((i for i in cart["items"] if i["dish_id"] == dish_id), None)
    new_qty = (existing["quantity"] if existing else 0) + quantity
    if new_qty > s.max_line_quantity:
        raise ServiceError("INVALID_QUANTITY", f"max {s.max_line_quantity} per item (cart already has {new_qty - quantity})", status=422)
    if existing:
        existing["quantity"] = new_qty
    else:
        cart["items"].append({"dish_id": dish_id, "quantity": quantity})
    cart["restaurant_id"] = rest["id"]
    await _save(db, cart)
    return public(await view(db, user))


async def update_item(db: Any, user: dict[str, Any], dish_id: str, quantity: int) -> dict[str, Any]:
    s = get_settings()
    if not isinstance(quantity, int) or not 0 <= quantity <= s.max_line_quantity:
        raise ServiceError("INVALID_QUANTITY", f"quantity must be 0-{s.max_line_quantity} (0 removes)", status=422)
    cart = await _cart_doc(db, user["_id"])
    line = next((i for i in cart["items"] if i["dish_id"] == dish_id), None)
    if not line:
        raise ServiceError("ITEM_NOT_IN_CART", f"{dish_id} is not in the cart", status=404)
    if quantity == 0:
        cart["items"].remove(line)
    else:
        dish = await db.dishes.find_one({"_id": dish_id})
        reasons = session_constraints(user, cart).reasons(dish)
        if reasons:
            raise violation_error([(dish, reasons)])
        line["quantity"] = quantity
    if not cart["items"]:
        cart["restaurant_id"] = None
    await _save(db, cart)
    return public(await view(db, user))


async def clear(db: Any, user: dict[str, Any]) -> dict[str, Any]:
    cart = await _cart_doc(db, user["_id"])
    cart.update(items=[], restaurant_id=None)
    await _save(db, cart)
    return public(await view(db, user))
