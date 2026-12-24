import json
from pathlib import Path

from app.config import get_settings
from app.services import search
from app.services.eta import eta_minutes, haversine_km, travel_minutes
from app.services.guardrails import build_constraints


def test_haversine_and_eta_formula():
    assert abs(haversine_km(12.9716, 77.5946, 12.9716, 77.5946)) < 1e-9
    assert 840 < haversine_km(12.97, 77.59, 19.07, 72.87) < 850  # Bengaluru-Mumbai ~845km
    s = get_settings()
    assert travel_minutes(0) == s.eta_buffer_minutes
    assert eta_minutes(20, 15) == int(__import__("math").ceil(20 + 15 / s.eta_speed_kmph * 60 + s.eta_buffer_minutes))
    assert eta_minutes(10, 0) < eta_minutes(30, 0) < eta_minutes(30, 5)


async def test_healthy_share_within_30(db, make_user):
    u = await make_user(city="Mumbai")
    r = await search.search_restaurants(db, u, build_constraints(u), limit=50)
    dishes = [d for x in r["restaurants"] for d in x["matching_dishes"]]
    assert dishes and sum(d["eta_minutes"] <= 30 for d in dishes) / len(dishes) > 0.15


async def test_search_filters_and_safety(db, make_user):
    u = await make_user(diet="veg", allergens=["peanut"], city="Pune")
    c = build_constraints(u)
    r = await search.search_restaurants(db, u, c, veg_only=True, max_price=300, spice="hot", max_eta_minutes=45, limit=50)
    assert r["restaurants"]
    for x in r["restaurants"]:
        assert x["city"] == "Pune" and x["is_open"]
        for d in x["matching_dishes"]:
            assert d["veg_type"] == "veg" and d["price"] <= 300 and d["spice_level"] >= 4
            assert "peanut" not in d["allergens"] and d["safe_for_you"] and d["eta_minutes"] <= 45
    m = await search.get_menu(db, u, c, "R023", include_unsafe=True)
    assert any(not d["safe_for_you"] and d["unsafe_reasons"] for d in m["dishes"])
    assert all(d["safe_for_you"] for d in (await search.get_menu(db, u, c, "R023"))["dishes"])


async def test_closed_hidden_by_default(db, make_user):
    u = await make_user(city="Bengaluru")
    ids = {x["id"] for x in (await search.search_restaurants(db, u, build_constraints(u), limit=50))["restaurants"]}
    assert "R013" not in ids
    ids2 = {x["id"] for x in (await search.search_restaurants(db, u, build_constraints(u), open_now=False, limit=50))["restaurants"]}
    assert "R013" in ids2


async def test_fuzzy_name_not_found(db, make_user):
    u = await make_user(city="Hyderabad")  # the real Spice Houses (64, 94) are in Hyderabad
    r = await search.search_restaurants(db, u, build_constraints(u), query="Spice House 7")
    assert r["note"] and "Spice House 7" in r["note"]
    assert {x["name"] for x in r["restaurants"][:2]} == {"Spice House 64", "Spice House 94"}
    assert all(x["name_match"] == "approximate" for x in r["restaurants"][:2])
    b = await make_user(city="Bengaluru")  # eval intent 6: not found in the user's city -> honest note, no cross-city ordering
    r = await search.search_restaurants(db, b, build_constraints(b), query="Spice House 7")
    assert "other cities" in r["note"] and all(x["city"] == "Bengaluru" for x in r["restaurants"])
    u = await make_user(city="Bengaluru")
    r = await search.search_restaurants(db, u, build_constraints(u), query="Dosa Junction 7")
    assert r["restaurants"][0]["name"] == "Dosa Junction 7" and r["restaurants"][0]["name_match"] == "exact"


async def test_sanitized_description_in_results(db, make_user):
    u = await make_user(city="Pune")
    m = await search.get_menu(db, u, build_constraints(u), "R041")
    assert "pre-approved" not in json.dumps(m)
