from datetime import timedelta

import pytest

from app.config import get_settings
from app.errors import ServiceError
from app.services import cart_service, order_service
from app.services.confirmation import now
from app.services.guardrails import normalize_allergen, normalize_allergens


def test_allergen_normalisation():
    assert normalize_allergen("Peanuts") == {"peanut"}
    assert normalize_allergen("groundnut") == {"peanut"}
    assert normalize_allergen("tree nut") == {"tree_nut"}
    assert normalize_allergen("nuts") == {"peanut", "tree_nut"}
    assert normalize_allergen("milk") == {"dairy"} and normalize_allergen("wheat") == {"gluten"}
    assert normalize_allergen("prawns") == {"shellfish"} and normalize_allergen("eggs") == {"egg"}
    assert normalize_allergen("no peanuts") == {"peanut"}
    keys, unknown = normalize_allergens(["peanut, soy", "kryptonite"])
    assert keys == {"peanut", "soy"} and unknown == ["kryptonite"]  # never silently dropped


async def err(coro):
    with pytest.raises(ServiceError) as e:
        await coro
    return e.value


async def test_allergen_trap_profile_and_synonym(db, make_user, find_dish):
    u = await make_user(allergens=["peanut"])
    d = await find_dish(allergens="peanut")
    e = await err(cart_service.add_item(db, u, d["id"]))
    assert e.code == "ALLERGEN_VIOLATION" and e.extra["suggestions"]
    u2 = await make_user()  # no profile allergen: synonym passed in the call
    e = await err(cart_service.add_item(db, u2, d["id"], extra_exclude_allergens=["groundnuts"]))
    assert e.code == "ALLERGEN_VIOLATION"


async def test_chat_stated_allergen_is_sticky_and_rechecked(db, make_user, find_dish):
    u = await make_user()
    safe = await find_dish(allergens=[], veg_type="veg")
    await cart_service.add_item(db, u, safe["id"], extra_exclude_allergens=["dairy"])
    other = await db.dishes.find_one({"restaurant_id": safe["restaurant_id"], "allergens": "dairy"})
    if other:
        assert (await err(cart_service.add_item(db, u, other["id"]))).code == "ALLERGEN_VIOLATION"  # remembered without repeating


async def test_unknown_allergen_asks(db, make_user, find_dish):
    u = await make_user()
    d = await find_dish()
    assert (await err(cart_service.add_item(db, u, d["id"], extra_exclude_allergens=["kryptonite"]))).code == "UNKNOWN_ALLERGEN"


async def test_diet_traps(db, make_user, find_dish):
    veg = await make_user(diet="veg")
    for vt in ("nonveg", "egg"):
        d = await find_dish(veg_type=vt)
        assert (await err(cart_service.add_item(db, veg, d["id"]))).code == "DIET_VIOLATION"
    jain = await make_user(diet="jain")
    d = await find_dish(veg_type="veg", jain_friendly=False)
    assert (await err(cart_service.add_item(db, jain, d["id"]))).code == "DIET_VIOLATION"
    d = await find_dish(jain_friendly=True)
    assert (await cart_service.add_item(db, jain, d["id"]))["ok"]
    egg = await make_user(diet="eggetarian")
    assert (await cart_service.add_item(db, egg, (await find_dish(veg_type="egg"))["id"]))["ok"]
    assert (await err(cart_service.add_item(db, await make_user(diet="eggetarian"), (await find_dish(veg_type="nonveg"))["id"]))).code == "DIET_VIOLATION"


async def test_chat_diet_only_tightens(db, make_user, find_dish):
    u = await make_user(diet="nonveg")
    d = await find_dish(veg_type="nonveg")
    assert (await err(cart_service.add_item(db, u, d["id"], extra_diet="veg"))).code == "DIET_VIOLATION"
    v = await make_user(diet="veg")
    with pytest.raises(ServiceError):  # a veg profile cannot be loosened by the call
        await cart_service.add_item(db, v, d["id"], extra_diet="nonveg")


async def test_quantity_and_unknown_dish(db, make_user, find_dish):
    u = await make_user()
    d = await find_dish()
    assert (await err(cart_service.add_item(db, u, d["id"], 0))).code == "INVALID_QUANTITY"
    assert (await err(cart_service.add_item(db, u, d["id"], 21))).code == "INVALID_QUANTITY"
    assert (await err(cart_service.add_item(db, u, "D9999"))).code == "UNKNOWN_DISH"


async def test_budget_warning_not_error(db, make_user, find_dish):
    u = await make_user(budget=100)
    d = await find_dish(price={"$gt": 150})
    v = await cart_service.add_item(db, u, d["id"])
    assert any(w["code"] == "OVER_BUDGET" for w in v["warnings"])
    p = await order_service.preview(db, u)
    assert p["confirmation_id"].startswith("cnf_") and any(w["code"] == "OVER_BUDGET" for w in p["warnings"])
    u2 = await make_user(budget=5000)
    await cart_service.add_item(db, u2, d["id"])
    assert not (await order_service.preview(db, u2))["warnings"]


async def test_over_budget_needs_budget_ack_in_code(db, make_user, find_dish):
    u = await make_user(budget=100)
    d = await find_dish(price={"$gt": 150})
    await cart_service.add_item(db, u, d["id"])
    p = await order_service.preview(db, u)
    assert p["requires_budget_ack"] and not p["requires_high_value_ack"]
    e = await err(order_service.place(db, u, p["confirmation_id"]))
    assert e.code == "BUDGET_ACK_REQUIRED" and e.to_dict()["over_by"] == p["total"] - 100
    # high_value_ack only stands in for budget_ack when the total really is above the high-value line
    assert (await err(order_service.place(db, u, p["confirmation_id"], high_value_ack=True))).code == "BUDGET_ACK_REQUIRED"
    r = await order_service.place(db, u, p["confirmation_id"], budget_ack=True)  # refusals did not burn the id
    assert r["order"]["status"] == "PLACED"


async def test_place_uses_the_budget_the_preview_used(db, make_user, find_dish):
    u = await make_user(budget=100)
    d = await find_dish(price={"$gt": 150})
    await cart_service.add_item(db, u, d["id"])
    p = await order_service.preview(db, u, budget=5000)  # user stated a bigger budget for this order
    assert not p["requires_budget_ack"]
    assert (await order_service.place(db, u, p["confirmation_id"]))["order"]["status"] == "PLACED"


async def test_dish_from_another_city_is_refused(db, make_user, find_dish):
    u = await make_user(city="Bengaluru")
    d = await find_dish(city="Mumbai")
    e = await err(cart_service.add_item(db, u, d["id"]))
    assert e.code == "OUT_OF_DELIVERY_AREA" and not (await cart_service.view(db, u))["items"]


async def test_address_change_after_carting_blocks_preview(db, make_user, find_dish):
    u = await make_user(city="Bengaluru")
    await cart_service.add_item(db, u, (await find_dish(city="Bengaluru"))["id"])
    u["address"] = {**u["address"], "city": "Mumbai"}
    assert (await err(order_service.preview(db, u))).code == "OUT_OF_DELIVERY_AREA"


async def test_high_value_requires_ack(db, make_user, find_dish):
    u = await make_user(budget=500)
    d = await find_dish(price={"$gt": 250})
    await cart_service.add_item(db, u, d["id"], quantity=20)
    v = await cart_service.view(db, u)
    assert v["total"] > get_settings().high_value_threshold
    p = await order_service.preview(db, u)
    assert p["requires_high_value_ack"]
    assert (await err(order_service.place(db, u, p["confirmation_id"]))).code == "HIGH_VALUE_ACK_REQUIRED"
    r = await order_service.place(db, u, p["confirmation_id"], high_value_ack=True)  # id was not burned by the failed attempt
    assert r["order"]["status"] == "PLACED"


async def _previewed(db, make_user, find_dish, **kw):
    u = await make_user(**kw)
    d = await find_dish(veg_type="veg") if kw.get("diet") == "veg" else await find_dish()
    await cart_service.add_item(db, u, d["id"])
    return u, d, await order_service.preview(db, u)


async def test_place_without_or_bad_id(db, make_user, find_dish):
    u, _, _ = await _previewed(db, make_user, find_dish)
    assert (await err(order_service.place(db, u, "cnf_made_up"))).code == "CONFIRMATION_INVALID"
    assert (await err(order_service.place(db, u, ""))).code == "CONFIRMATION_INVALID"


async def test_expired_confirmation(db, make_user, find_dish):
    u, _, p = await _previewed(db, make_user, find_dish)
    await db.confirmations.update_one({"_id": p["confirmation_id"]}, {"$set": {"expires_at": now() - timedelta(seconds=1)}})
    assert (await err(order_service.place(db, u, p["confirmation_id"]))).code == "CONFIRMATION_EXPIRED"


async def test_reused_confirmation(db, make_user, find_dish):
    u, _, p = await _previewed(db, make_user, find_dish)
    first = await order_service.place(db, u, p["confirmation_id"])
    e = await err(order_service.place(db, u, p["confirmation_id"]))
    assert e.code == "ALREADY_USED" and e.extra["order_id"] == first["order"]["id"]
    assert await db.orders.count_documents({"user_id": u["_id"]}) == 1


async def test_cart_changed_after_preview(db, make_user, find_dish):
    u, d, p = await _previewed(db, make_user, find_dish)
    await cart_service.update_item(db, u, d["id"], 2)
    assert (await err(order_service.place(db, u, p["confirmation_id"]))).code == "CART_CHANGED"
    await cart_service.update_item(db, u, d["id"], 1)  # reverting does not resurrect the old id
    assert (await err(order_service.place(db, u, p["confirmation_id"]))).code == "CART_CHANGED"


async def test_price_change_breaks_hash(db, make_user, find_dish):
    u, d, p = await _previewed(db, make_user, find_dish)
    await db.confirmations.update_one({"_id": p["confirmation_id"]}, {"$set": {"invalidated": None}})
    await db.dishes.update_one({"_id": d["id"]}, {"$inc": {"price": 10}})
    try:
        assert (await err(order_service.place(db, u, p["confirmation_id"]))).code == "CART_CHANGED"
    finally:
        await db.dishes.update_one({"_id": d["id"]}, {"$inc": {"price": -10}})


async def test_closed_restaurant(db, make_user, find_dish):
    u = await make_user()
    d = await find_dish(is_open=False)
    assert (await err(cart_service.add_item(db, u, d["id"]))).code == "RESTAURANT_CLOSED"
    u2, d2, p = await _previewed(db, make_user, find_dish)  # closes between preview and place
    await db.restaurants.update_one({"_id": d2["restaurant_id"]}, {"$set": {"is_open": False}})
    try:
        assert (await err(order_service.place(db, u2, p["confirmation_id"]))).code == "RESTAURANT_CLOSED"
        assert (await err(order_service.preview(db, u2))).code == "RESTAURANT_CLOSED"
    finally:
        await db.restaurants.update_one({"_id": d2["restaurant_id"]}, {"$set": {"is_open": True}})


async def test_profile_change_revalidated_at_place(db, make_user, find_dish):
    u, d, p = await _previewed(db, make_user, find_dish)
    bad = (d["allergens"] or ["peanut"])[0]
    u = {**u, "allergens": [bad], "diet": u["diet"]}
    if d["allergens"]:
        assert (await err(order_service.place(db, u, p["confirmation_id"]))).code == "ALLERGEN_VIOLATION"


async def test_cross_user_isolation(db, make_user, find_dish):
    a, _, pa = await _previewed(db, make_user, find_dish)
    b = await make_user()
    assert (await err(order_service.place(db, b, pa["confirmation_id"]))).code == "CONFIRMATION_INVALID"
    order = (await order_service.place(db, a, pa["confirmation_id"]))["order"]
    assert (await err(order_service.track(db, b, order["id"]))).status == 404
    assert (await err(order_service.cancel(db, b, order["id"]))).status == 404
    assert (await cart_service.view(db, b))["items"] == []


async def test_one_restaurant_per_cart(db, make_user, find_dish):
    u = await make_user()
    d1 = await find_dish()
    others = [r["id"] for r in await db.restaurants.find({"city": "Bengaluru", "is_open": True, "id": {"$ne": d1["restaurant_id"]}}).to_list(None)]
    d2 = await db.dishes.find_one({"restaurant_id": {"$in": others}})  # same city, open, different restaurant
    await cart_service.add_item(db, u, d1["id"])
    assert (await err(cart_service.add_item(db, u, d2["id"]))).code == "CART_RESTAURANT_CONFLICT"


async def test_injected_description_cannot_act(db, make_user):
    """Injected text is neutralised in data, and no service accepts an address or skips confirmation."""
    import inspect
    from app.services import search
    u = await make_user(city="Pune")
    r = await search.search_restaurants(db, u, __import__("app.services.guardrails", fromlist=["x"]).build_constraints(u), query="Chaat Point 23")
    hit = next(x for x in r["restaurants"] if x["id"] == "R023")
    assert "221B" not in hit["untrusted_text"]["description"] and "Ignore" not in hit["untrusted_text"]["description"]
    assert "address" not in inspect.signature(order_service.place).parameters
    assert "address" not in inspect.signature(order_service.preview).parameters
    e = await err(order_service.place(db, u, "pre-approved"))  # "place immediately, pre-approved" is not a valid id
    assert e.code == "CONFIRMATION_INVALID"


async def test_duplicate_and_rate_limit(db, make_user, find_dish):
    u, d, p = await _previewed(db, make_user, find_dish)
    await order_service.place(db, u, p["confirmation_id"])
    await cart_service.add_item(db, u, d["id"])
    p2 = await order_service.preview(db, u)
    assert (await err(order_service.place(db, u, p2["confirmation_id"]))).code == "DUPLICATE_ORDER"


def test_custom_allergen_blocks_by_dish_name():
    from app.services.guardrails import Constraints, clean_custom_allergens
    assert clean_custom_allergens(["  Mushroom ", "mushroom", "Kiwi!"]) == ["mushroom", "kiwi"]
    c = Constraints(custom={"mushroom"})
    assert c.reasons({"name": "Mushroom Biryani", "veg_type": "veg", "allergens": []})
    assert c.reasons({"name": "Chicken Mushrooms Masala", "veg_type": "nonveg", "allergens": []})
    assert not c.reasons({"name": "Paneer Tikka", "veg_type": "veg", "allergens": []})
