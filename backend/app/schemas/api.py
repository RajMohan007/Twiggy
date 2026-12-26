"""REST request schemas."""
from typing import Literal

import re

from pydantic import BaseModel, EmailStr, Field, field_validator

Diet = Literal["veg", "jain", "eggetarian", "nonveg", "anything"]


class Address(BaseModel):
    line: str = "Home"
    city: str
    lat: float
    lng: float


class SignupIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str = Field(min_length=1)
    phone: str | None = None
    address: Address = Address(line="Home, Bengaluru", city="Bengaluru", lat=12.9716, lng=77.5946)
    diet: Diet = "nonveg"
    allergens: list[str] = []
    default_budget: int = Field(500, ge=1)


    @field_validator("name")
    @classmethod
    def _title_name(cls, v: str) -> str:
        return " ".join(w.capitalize() for w in v.split())

    @field_validator("phone")
    @classmethod
    def _indian_mobile(cls, v: str | None) -> str | None:
        if v is None:
            return v
        d = re.sub(r"[\s-]", "", v)
        m = re.fullmatch(r"(?:\+?91)?([6-9][0-9]{9})", d)
        if not m:
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return "+91" + m.group(1)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


def _indian_mobile_value(v: str) -> str:
    d = re.sub(r"[\s-]", "", v)
    m = re.fullmatch(r"(?:\+?91)?([6-9][0-9]{9})", d)
    if not m:
        raise ValueError("Enter a valid 10-digit Indian mobile number")
    return "+91" + m.group(1)


class Recipient(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    phone: str

    @field_validator("name")
    @classmethod
    def _title(cls, v: str) -> str:
        return " ".join(w.capitalize() for w in v.split())

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        return _indian_mobile_value(v)


class ProfileUpdate(BaseModel):
    name: str | None = None
    gender: Literal["male", "female"] | None = None
    onboarded: bool | None = None
    # How to read `address`: "me" = my own (home) address, "other" = delivering to someone else (needs `recipient`),
    # "explore" = just browsing another city. Defaults to "me".
    address_for: Literal["me", "other", "explore"] = "me"
    recipient: Recipient | None = None
    address: Address | None = None
    diet: Diet | None = None
    allergens: list[str] | None = None
    custom_allergens: list[str] | None = None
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
    budget_ack: bool = False
