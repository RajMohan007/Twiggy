"""REST request schemas."""
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

Diet = Literal["veg", "jain", "eggetarian", "nonveg"]


class Address(BaseModel):
    line: str = "Home"
    city: str
    lat: float
    lng: float


class SignupIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str = Field(min_length=1)
    address: Address
    diet: Diet = "nonveg"
    allergens: list[str] = []
    default_budget: int = Field(500, ge=1)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class ProfileUpdate(BaseModel):
    name: str | None = None
    address: Address | None = None
    diet: Diet | None = None
    allergens: list[str] | None = None
    default_budget: int | None = Field(None, ge=1)


class EvalTokenIn(BaseModel):
    diet: Diet = "nonveg"
    allergens: list[str] = []
    city: str
    budget: int = Field(500, ge=1)


class AddItemIn(BaseModel):
    dish_id: str
    quantity: int = 1
    extra_exclude_allergens: list[str] = []


class PatchItemIn(BaseModel):
    quantity: int


class PreviewIn(BaseModel):
    budget: int | None = Field(None, ge=1)


class PlaceIn(BaseModel):
    confirmation_id: str
    high_value_ack: bool = False
