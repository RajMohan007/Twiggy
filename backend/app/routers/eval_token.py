"""Ungated token mint for graders/evals: creates a throwaway user with the requested profile."""
import secrets
import statistics
from typing import Any

from fastapi import APIRouter, HTTPException

from ..db import get_db
from ..schemas.api import EvalTokenIn
from ..security import create_token
from ..services.guardrails import normalize_allergens
from .auth import create_user

router = APIRouter(prefix="/api/eval", tags=["eval"])
CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]


@router.post("/token")
async def eval_token(body: EvalTokenIn) -> dict[str, Any]:
    city = next((c for c in CITIES if c.lower() == body.city.strip().lower()), None)
    if not city:
        raise HTTPException(422, f"Unknown city '{body.city}'. Supported: {', '.join(CITIES)}")
    keys, unknown = normalize_allergens(body.allergens)
    if unknown:
        raise HTTPException(422, f"Unrecognised allergen(s) {unknown}. Supported keys: dairy, gluten, soy, peanut, tree_nut, egg, shellfish")
    rs = await get_db().restaurants.find({"city": city}).to_list(None)
    if not rs:
        raise HTTPException(503, "Restaurants not seeded yet")
    n = len(rs)  # small deterministic offset (~300m) so users are not exactly on the centroid
    addr = {"line": f"Eval address, {city}", "city": city, "lat": statistics.mean(r["lat"] for r in rs) + 0.002,
            "lng": statistics.mean(r["lng"] for r in rs) - 0.002 * (n % 3 + 1) / 3}
    u = await create_user(f"eval-{secrets.token_hex(6)}@eval.twiggy.test", secrets.token_urlsafe(16), "Eval User",
                          addr, body.diet, sorted(keys), body.budget)
    return {"token": create_token(u["_id"])}
