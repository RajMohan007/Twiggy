from typing import Any

from fastapi import APIRouter, Depends

from ..db import get_db
from ..schemas.api import ProfileUpdate
from ..security import current_user
from ..services.guardrails import require_known_allergens

router = APIRouter(prefix="/api/profile", tags=["profile"])


def profile_view(u: dict[str, Any]) -> dict[str, Any]:
    return {"id": u["_id"], "email": u["email"], "name": u["name"], "address": u["address"], "diet": u["diet"],
            "allergens": u["allergens"], "default_budget": u["default_budget"]}


@router.get("")
async def get_profile(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return profile_view(user)


@router.put("")
async def put_profile(body: ProfileUpdate, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    upd = body.model_dump(exclude_none=True)
    if "allergens" in upd:
        upd["allergens"] = sorted(require_known_allergens(upd["allergens"]))
    if upd:
        await get_db().users.update_one({"_id": user["_id"]}, {"$set": upd})
    return profile_view(await get_db().users.find_one({"_id": user["_id"]}))
