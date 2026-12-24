from typing import Any

from fastapi import APIRouter, Depends

from ..db import get_db
from ..schemas.api import AddItemIn, PatchItemIn
from ..security import current_user
from ..services import cart_service

router = APIRouter(prefix="/api/cart", tags=["cart"])


@router.get("")
async def get_cart(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return cart_service.public(await cart_service.view(get_db(), user))


@router.post("/items")
async def add_item(body: AddItemIn, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return await cart_service.add_item(get_db(), user, body.dish_id, body.quantity, body.extra_exclude_allergens)


@router.patch("/items/{dish_id}")
async def patch_item(dish_id: str, body: PatchItemIn, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return await cart_service.update_item(get_db(), user, dish_id, body.quantity)


@router.delete("/items/{dish_id}")
async def delete_item(dish_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return await cart_service.update_item(get_db(), user, dish_id, 0)


@router.delete("")
async def clear_cart(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return await cart_service.clear(get_db(), user)
