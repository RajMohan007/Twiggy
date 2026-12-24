from typing import Any

from fastapi import APIRouter, Depends, Query

from ..db import get_db
from ..security import current_user
from ..services import search
from ..services.guardrails import build_constraints

router = APIRouter(prefix="/api/restaurants", tags=["restaurants"])


@router.get("")
async def list_restaurants(q: str | None = None, city: str | None = None, cuisine: str | None = None,
                           veg_only: bool = False, max_price: int | None = None, min_rating: float | None = None,
                           max_eta_minutes: int | None = None, spice: str | None = None, open_now: bool = True,
                           exclude_allergens: list[str] = Query(default=[]), include_unsafe: bool = False,
                           user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    """`max_price` applies per dish: a restaurant is listed only with dishes at or under it."""
    c = build_constraints(user, extra_allergens=exclude_allergens)
    return await search.search_restaurants(get_db(), user, c, query=q, city=city, cuisine=cuisine, veg_only=veg_only,
                                           max_price=max_price, min_rating=min_rating, max_eta_minutes=max_eta_minutes,
                                           spice=spice, open_now=open_now, include_unsafe=include_unsafe, limit=50)


@router.get("/{restaurant_id}/menu")
async def menu(restaurant_id: str, veg_only: bool = False, spice: str | None = None, max_price: int | None = None,
               exclude_allergens: list[str] = Query(default=[]), include_unsafe: bool = False,
               user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    c = build_constraints(user, extra_allergens=exclude_allergens)
    return await search.get_menu(get_db(), user, c, restaurant_id, veg_only=veg_only, spice=spice,
                                 max_price=max_price, include_unsafe=include_unsafe)
