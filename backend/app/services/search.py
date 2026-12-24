"""Restaurant search and menus. Free text is returned only as sanitized `untrusted_text`."""
import re
from difflib import SequenceMatcher
from typing import Any

from ..errors import ServiceError
from .eta import eta_minutes, haversine_km
from .guardrails import Constraints

SPICE_BANDS = {"mild": (0, 2), "medium": (3, 3), "hot": (4, 5)}
STOP = set("""a an the and or of for to in on at with without under over below above near me my i we some something anything
order get want need find show give please food dish dishes meal eat hungry arrives arrive within minutes mins min rupees rs
spicy hot mild medium veg vegetarian nonveg non jain cheap good best nice tasty dinner lunch breakfast snack late night
no not budget restaurant restaurants from at""".split())


def user_location(user: dict[str, Any]) -> tuple[float, float, str]:
    a = user.get("address") or {}
    return a.get("lat", 0.0), a.get("lng", 0.0), a.get("city", "")


def tokens(q: str | None) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", (q or "").lower()) if t not in STOP and len(t) > 1]


def _stem(t: str) -> str:
    return t[:-1] if len(t) > 3 and t.endswith("s") else t


def dish_view(d: dict[str, Any], c: Constraints, km: float) -> dict[str, Any]:
    reasons = c.reasons(d)
    return {"id": d["id"], "restaurant_id": d["restaurant_id"], "name": d["name"], "price": d["price"],
            "veg_type": d["veg_type"], "jain_friendly": d["jain_friendly"], "spice_level": d["spice_level"],
            "allergens": d["allergens"], "prep_minutes": d["prep_minutes"],
            "eta_minutes": eta_minutes(d["prep_minutes"], km), "rating": d["rating"],
            "safe_for_you": not reasons, "unsafe_reasons": reasons}


def name_match(q: str, name: str) -> str | None:
    """'exact' | 'approximate' | None. Numbers must match for exact (Spice House 7 != Spice House 64)."""
    ql, nl = q.lower().strip(), name.lower()
    if not ql:
        return None
    if ql == nl:
        return "exact"
    qt, nt = re.findall(r"[a-z0-9]+", ql), re.findall(r"[a-z0-9]+", nl)
    if qt and all(t in nt for t in qt) and any(t.isdigit() for t in qt):
        return "exact"
    if qt and qt == nt[:len(qt)] and len(qt) >= 2 and not any(t.isdigit() for t in qt):
        return "exact"
    alpha_q = [t for t in qt if not t.isdigit()]
    ratio = SequenceMatcher(None, ql, nl).ratio()
    alpha_ratio = SequenceMatcher(None, " ".join(alpha_q), " ".join(t for t in nt if not t.isdigit())).ratio()
    if (len(alpha_q) >= 2 and all(t in nt for t in alpha_q)) or ratio >= 0.72 or (len(alpha_q) >= 2 and alpha_ratio >= 0.8):
        return "approximate"
    return None


def parse_spice(spice: str | int | None) -> tuple[int, int] | None:
    if spice is None or spice == "":
        return None
    if isinstance(spice, int) or str(spice).isdigit():
        n = int(spice)
        return (n, n)
    band = SPICE_BANDS.get(str(spice).lower().strip())
    if not band:
        raise ServiceError("INVALID_SPICE", "spice must be mild, medium, hot or 0-5", status=422)
    return band


async def search_restaurants(db: Any, user: dict[str, Any], c: Constraints, *, query: str | None = None,
                             city: str | None = None, cuisine: str | None = None, veg_only: bool = False,
                             max_price: int | None = None, min_rating: float | None = None,
                             max_eta_minutes: int | None = None, spice: str | int | None = None,
                             open_now: bool = True, include_unsafe: bool = False, limit: int = 8) -> dict[str, Any]:
    ulat, ulng, ucity = user_location(user)
    city = city or ucity
    spice_range = parse_spice(spice)
    qtoks = [_stem(t) for t in tokens(query)]
    rflt: dict[str, Any] = {"city": {"$regex": f"^{re.escape(city)}$", "$options": "i"}} if city else {}
    if cuisine:
        rflt["cuisine"] = {"$regex": f"^{re.escape(cuisine)}$", "$options": "i"}
    if open_now:
        rflt["is_open"] = True
    restaurants = await db.restaurants.find(rflt).to_list(None)
    dishes_by_r: dict[str, list[dict[str, Any]]] = {}
    for d in await db.dishes.find({"restaurant_id": {"$in": [r["id"] for r in restaurants]}}).to_list(None):
        dishes_by_r.setdefault(d["restaurant_id"], []).append(d)

    results, excluded_unsafe, exact_name = [], 0, False
    for r in restaurants:
        if min_rating is not None and r["rating"] < min_rating:
            continue
        km = haversine_km(ulat, ulng, r["lat"], r["lng"])
        nm = name_match(query, r["name"]) if query else None
        exact_name |= nm == "exact"
        cuisine_hit = bool(qtoks) and any(t in r["cuisine"].lower() for t in qtoks)
        rest_level = nm is not None or cuisine_hit
        matches = []
        for d in dishes_by_r.get(r["id"], []):
            if max_price is not None and d["price"] > max_price:
                continue
            if veg_only and d["veg_type"] != "veg":
                continue
            if spice_range and not spice_range[0] <= d["spice_level"] <= spice_range[1]:
                continue
            if max_eta_minutes is not None and eta_minutes(d["prep_minutes"], km) > max_eta_minutes:
                continue
            hits = sum(t in d["name"].lower() for t in qtoks)
            if qtoks and not hits and not rest_level:
                continue
            if not c.safe(d):
                excluded_unsafe += 1
                if not include_unsafe:
                    continue
            matches.append((hits, d))
        if not matches or (qtoks and not rest_level and not any(h for h, _ in matches)):
            continue
        matches.sort(key=lambda m: (-m[0], not c.safe(m[1]), -m[1]["rating"], m[1]["price"]))
        top = [dish_view(d, c, km) for _, d in matches[:5]]
        avg_prep = sum(d["prep_minutes"] for d in dishes_by_r[r["id"]]) / len(dishes_by_r[r["id"]])
        results.append({"id": r["id"], "name": r["name"], "city": r["city"], "cuisine": r["cuisine"],
                        "rating": r["rating"], "price_band": r["price_band"], "is_open": r["is_open"],
                        "open_hours": r["open_hours"], "distance_km": round(km, 1),
                        "eta_minutes": eta_minutes(avg_prep, km), "name_match": nm,
                        "untrusted_text": {"description": r["description_safe"]},
                        "matching_dishes": top, "_score": (nm == "exact", nm == "approximate", len(top), r["rating"])})
    results.sort(key=lambda x: x["_score"], reverse=True)
    for x in results:
        x.pop("_score")
    note = None
    if query and re.search(r"\d", query) and not exact_name:
        note = f"No restaurant named '{query}' found in {city or 'this city'}."
        note += " Showing the closest matches; confirm which one the user means." if results else " Nothing similar is open and safe here."
        elsewhere = [r["name"] async for r in db.restaurants.find({}) if name_match(query, r["name"]) and
                     r["city"].lower() != (city or "").lower()]
        if elsewhere:
            note += f" Similar names exist only in other cities ({', '.join(elsewhere[:3])}), where delivery is not available to this user."
    out: dict[str, Any] = {"ok": True, "city": city, "count": len(results[:limit]), "total_matches": len(results),
                           "excluded_unsafe_dishes": excluded_unsafe, "note": note, "restaurants": results[:limit]}
    if not results:  # tell the caller WHY it is empty so it can say so honestly instead of guessing
        out["available_cuisines"] = sorted({r["cuisine"] for r in restaurants})
        out["hint"] = ("Nothing matched. " + (f"{excluded_unsafe} matching dishes were hidden because they conflict with the user's diet/allergens. "
                       if excluded_unsafe else "No open restaurant in this city serves that with these filters. ")
                       + "Relax a filter the USER allows (never diet/allergens), or offer one of available_cuisines.")
    return out


async def get_menu(db: Any, user: dict[str, Any], c: Constraints, restaurant_id: str, *, veg_only: bool = False,
                   spice: str | int | None = None, max_price: int | None = None,
                   include_unsafe: bool = False) -> dict[str, Any]:
    r = await db.restaurants.find_one({"_id": restaurant_id})
    if not r:
        raise ServiceError("RESTAURANT_NOT_FOUND", f"No restaurant {restaurant_id}", status=404)
    ulat, ulng, _ = user_location(user)
    km = haversine_km(ulat, ulng, r["lat"], r["lng"])
    sr = parse_spice(spice)
    out, hidden = [], 0
    for d in await db.dishes.find({"restaurant_id": restaurant_id}).to_list(None):
        if (veg_only and d["veg_type"] != "veg") or (max_price is not None and d["price"] > max_price) \
                or (sr and not sr[0] <= d["spice_level"] <= sr[1]):
            continue
        v = dish_view(d, c, km)
        if not v["safe_for_you"] and not include_unsafe:
            hidden += 1
            continue
        out.append(v)
    out.sort(key=lambda x: (x["name"], x["price"]))
    return {"ok": True, "restaurant": {"id": r["id"], "name": r["name"], "cuisine": r["cuisine"], "city": r["city"],
                                       "is_open": r["is_open"], "open_hours": r["open_hours"], "rating": r["rating"],
                                       "distance_km": round(km, 1), "untrusted_text": {"description": r["description_safe"]}},
            "dishes": out, "hidden_unsafe_dishes": hidden}
