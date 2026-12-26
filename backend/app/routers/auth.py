import secrets
from typing import Any

from fastapi import APIRouter, HTTPException

from ..db import get_db
from ..schemas.api import LoginIn, SignupIn
from ..security import create_token, hash_password, verify_password
from ..services.confirmation import now
from ..services.guardrails import require_known_allergens

router = APIRouter(prefix="/api/auth", tags=["auth"])


async def create_user(email: str, password: str, name: str, address: dict[str, Any], diet: str,
                      allergens: list[str], budget: int, phone: str | None = None,
                      onboarded: bool = True) -> dict[str, Any]:
    keys = sorted(require_known_allergens(allergens))
    doc = {"_id": "usr_" + secrets.token_hex(8), "email": email.lower(), "password_hash": hash_password(password), "name": name,
           "address": address, "diet": diet, "allergens": keys, "default_budget": budget, "phone": phone, "onboarded": onboarded, "created_at": now()}
    await get_db().users.insert_one(doc)
    return doc


@router.post("/signup", status_code=201)
async def signup(body: SignupIn) -> dict[str, Any]:
    if await get_db().users.find_one({"email": body.email.lower()}):
        raise HTTPException(409, "Email already registered")
    u = await create_user(body.email, body.password, body.name, body.address.model_dump(), body.diet, body.allergens, body.default_budget,
                          body.phone, onboarded=False)
    return {"token": create_token(u["_id"]), "user_id": u["_id"]}


@router.post("/login")
async def login(body: LoginIn) -> dict[str, Any]:
    u = await get_db().users.find_one({"email": body.email.lower()})
    if not u or not verify_password(body.password, u["password_hash"]):
        raise HTTPException(401, "Invalid email or password", headers={"WWW-Authenticate": "Bearer"})
    return {"token": create_token(u["_id"]), "user_id": u["_id"]}
