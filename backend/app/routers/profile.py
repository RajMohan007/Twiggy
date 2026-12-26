from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from ..db import get_db
from ..schemas.api import ProfileUpdate
from ..security import current_user
from ..services.guardrails import clean_custom_allergens, require_known_allergens

router = APIRouter(prefix="/api/profile", tags=["profile"])


def profile_view(u: dict[str, Any]) -> dict[str, Any]:
    return {"id": u["_id"], "email": u["email"], "name": u["name"], "address": u["address"], "diet": u["diet"],
            "allergens": u["allergens"], "default_budget": u["default_budget"],
            "custom_allergens": u.get("custom_allergens", []), "home_address": u.get("home_address") or u["address"], "recipient": u.get("recipient"), "exploring": bool(u.get("exploring")), "gender": u.get("gender"), "phone": u.get("phone"), "onboarded": u.get("onboarded", True)}


@router.get("")
async def get_profile(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return profile_view(user)


@router.put("")
async def put_profile(body: ProfileUpdate, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    upd = body.model_dump(exclude_none=True, exclude={"address_for", "recipient"})
    if "address" in upd:
        if body.address_for == "other":
            if not body.recipient:
                raise HTTPException(422, "Recipient name and phone are required when ordering for someone else")
            upd["recipient"] = body.recipient.model_dump()
        else:
            upd["recipient"] = None
            if body.address_for == "me":
                upd["home_address"] = upd["address"]
        upd["exploring"] = body.address_for == "explore"
    if "allergens" in upd:
        upd["allergens"] = sorted(require_known_allergens(upd["allergens"]))
    if "custom_allergens" in upd:
        upd["custom_allergens"] = clean_custom_allergens(upd["custom_allergens"])
    if upd:
        await get_db().users.update_one({"_id": user["_id"]}, {"$set": upd})
    return profile_view(await get_db().users.find_one({"_id": user["_id"]}))
