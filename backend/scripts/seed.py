"""Idempotent seed: python -m scripts.seed [--force]."""
import asyncio
import json
import sys
from pathlib import Path
from typing import Any

from pymongo import ReplaceOne

from app.config import get_settings
from app.db import ensure_indexes, get_db
from app.services.sanitize import sanitize_description, sanitize_short_text


def _load(name: str) -> list[dict[str, Any]]:
    return json.loads((Path(get_settings().data_dir) / name).read_text(encoding="utf-8"))


def prepare_restaurants(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for r in rows:
        safe, flagged = sanitize_description(r.get("description", ""))
        name_safe, name_flag = sanitize_short_text(r["name"])
        out.append({**r, "_id": r["id"], "description_raw": r.get("description", ""), "description_safe": safe,
                    "name": name_safe or r["id"], "injection_flagged": flagged or name_flag})
    return out


def prepare_dishes(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for d in rows:
        name, flagged = sanitize_short_text(d["name"])
        out.append({**d, "_id": d["id"], "name": name or d["id"], "injection_flagged": flagged,
                    "allergens": sorted(d.get("allergens", []))})
    return out


async def seed(db: Any = None, force: bool = False) -> dict[str, int]:
    db = db if db is not None else get_db()
    await ensure_indexes(db)
    if not force and await db.restaurants.count_documents({}) >= 120 and await db.dishes.count_documents({}) >= 3000:
        return {"restaurants": 0, "dishes": 0}
    rs, ds = prepare_restaurants(_load("restaurants.json")), prepare_dishes(_load("dishes.json"))
    for coll, docs in ((db.restaurants, rs), (db.dishes, ds)):  # upserts keep ids stable and the script re-runnable
        if get_settings().mongo_url.startswith("mongomock"):  # mongomock lacks newer pymongo bulk-op kwargs
            for d in docs:
                await coll.replace_one({"_id": d["_id"]}, d, upsert=True)
        else:
            await coll.bulk_write([ReplaceOne({"_id": d["_id"]}, d, upsert=True) for d in docs], ordered=False)
    return {"restaurants": len(rs), "dishes": len(ds)}


if __name__ == "__main__":
    print(asyncio.run(seed(force="--force" in sys.argv)))
