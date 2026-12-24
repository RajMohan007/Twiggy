"""G2 preference memory: a read-only summary built from delivered orders."""
from collections import Counter
from typing import Any


async def build_memory(db: Any, user_id: str) -> dict[str, Any]:
    orders = await db.orders.find({"user_id": user_id, "status": "DELIVERED"}).sort("placed_at", -1).to_list(50)
    rests: Counter[str] = Counter()
    names: dict[str, str] = {}
    dishes: Counter[str] = Counter()
    for o in orders:
        rests[o["restaurant"]["id"]] += 1
        names[o["restaurant"]["id"]] = o["restaurant"]["name"]
        for it in o["items"]:
            dishes[f"{it['name']}"] += it["quantity"]
    last = orders[0] if orders else None
    return {"delivered_orders": len(orders),
            "frequent_restaurants": [{"id": r, "name": names[r], "orders": n} for r, n in rests.most_common(3)],
            "frequent_dishes": [{"name": d, "count": n} for d, n in dishes.most_common(5)],
            "last_order": {"restaurant": last["restaurant"]["name"], "restaurant_id": last["restaurant"]["id"],
                           "items": [{"dish_id": i["dish_id"], "name": i["name"], "quantity": i["quantity"]} for i in last["items"]]}
            if last else None}
