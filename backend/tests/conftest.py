import asyncio
import os
import secrets
from typing import Any

import pytest

os.environ["MONGO_URL"] = "mongomock://"
os.environ["SEED_ON_START"] = "true"
os.environ["SIM_SPEED"] = "1000"
# Env vars beat .env: tests never see a developer's real LLM key, so no test calls a live model.
os.environ["LLM_API_KEY"] = ""

from app import db as dbmod  # noqa: E402
from app.routers.auth import create_user  # noqa: E402
from scripts.seed import seed  # noqa: E402


@pytest.fixture(scope="session")
def _seeded() -> Any:
    dbmod.reset_db()
    db = dbmod.get_db()
    asyncio.run(seed(db))
    return db


@pytest.fixture
async def db(_seeded: Any) -> Any:
    for c in ("users", "carts", "orders", "confirmations", "conversations"):
        await _seeded[c].delete_many({})
    return _seeded


CENTROIDS = {"Bengaluru": (13.0, 77.6), "Mumbai": (19.07, 72.87), "Pune": (18.52, 73.85), "Delhi": (28.6, 77.2),
             "Hyderabad": (17.4, 78.47), "Chennai": (13.08, 80.27)}


@pytest.fixture
def make_user(db: Any) -> Any:
    async def _mk(diet: str = "nonveg", allergens: list[str] | None = None, city: str = "Bengaluru", budget: int = 500) -> dict[str, Any]:
        rs = await db.restaurants.find({"city": city}).to_list(None)
        addr = {"line": "1 Test St", "city": city, "lat": sum(r["lat"] for r in rs) / len(rs), "lng": sum(r["lng"] for r in rs) / len(rs)}
        return await create_user(f"{secrets.token_hex(4)}@t.test", "pw123456", "T", addr, diet, allergens or [], budget)
    return _mk


@pytest.fixture
def find_dish(db: Any) -> Any:
    async def _f(city: str = "Bengaluru", is_open: bool = True, **flt: Any) -> dict[str, Any]:
        rids = [r["id"] for r in await db.restaurants.find({"city": city, "is_open": is_open}).to_list(None)]
        q = {"restaurant_id": {"$in": rids}, **flt}
        d = await db.dishes.find_one(q)
        assert d, f"no dish for {q}"
        return d
    return _f


import socket  # noqa: E402
import threading  # noqa: E402
import time  # noqa: E402

import uvicorn  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest.fixture(scope="session")
def server(_seeded: Any) -> Any:
    """Real HTTP server (uvicorn in a thread) so MCP/Genie tests use the genuine transport."""
    sock = socket.socket(); sock.bind(("127.0.0.1", 0)); port = sock.getsockname()[1]; sock.close()
    srv = uvicorn.Server(uvicorn.Config(create_app(), host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    for _ in range(100):
        if srv.started:
            break
        time.sleep(0.1)
    get_settings().internal_mcp_url = f"http://127.0.0.1:{port}/mcp"
    yield f"http://127.0.0.1:{port}"
    srv.should_exit = True
    t.join(5)
