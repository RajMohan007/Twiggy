import asyncio
from contextlib import asynccontextmanager
import json
import socket
import threading
import time
from typing import Any

import httpx
import pytest
import uvicorn
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client

from app.main import create_app

REQUIRED = {"search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"}


@pytest.fixture(scope="module")
def server(_seeded: Any) -> Any:
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    srv = uvicorn.Server(uvicorn.Config(create_app(), host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    for _ in range(100):
        if srv.started:
            break
        time.sleep(0.1)
    yield f"http://127.0.0.1:{port}"
    srv.should_exit = True
    t.join(5)


async def mint(base: str, **body: Any) -> str:
    async with httpx.AsyncClient() as c:
        r = await c.post(f"{base}/api/eval/token", json={"city": "Bengaluru", **body})
        return r.json()["token"]


@asynccontextmanager
async def Session(base: str, token: str) -> Any:
    async with streamablehttp_client(f"{base}/mcp", headers={"Authorization": f"Bearer {token}"}) as (r, w, _):
        async with ClientSession(r, w) as s:
            await s.initialize()
            yield Client(s)


class Client:
    def __init__(self, s: ClientSession) -> None:
        self.s = s

    async def call(self, name: str, **args: Any) -> dict[str, Any]:
        r = await self.s.call_tool(name, args)
        return r.structuredContent if r.structuredContent is not None else json.loads(r.content[0].text)


async def test_unauthenticated_gets_401(server):
    async with httpx.AsyncClient() as c:
        for h in ({}, {"Authorization": "Bearer nope"}):
            r = await c.post(f"{server}/mcp", headers={"Accept": "application/json, text/event-stream", **h}, json={"jsonrpc": "2.0", "id": 1, "method": "ping"})
            assert r.status_code == 401 and "bearer" in r.headers["www-authenticate"].lower()


async def test_tools_listed_with_schemas(server):
    async with Session(server, await mint(server)) as m:
        tools = {t.name: t for t in (await m.s.list_tools()).tools}
        assert REQUIRED <= set(tools)
        for n in REQUIRED:
            assert tools[n].inputSchema and tools[n].outputSchema and tools[n].description


async def test_full_flow(server):
    async with Session(server, await mint(server, diet="veg", allergens=["peanut"], budget=600)) as m:
        r = await m.call("search_restaurants", query="dosa", extra_exclude_allergens=["peanuts"])
        assert r["ok"] and r["restaurants"]
        dish = r["restaurants"][0]["matching_dishes"][0]
        assert dish["safe_for_you"] and "peanut" not in dish["allergens"] and dish["veg_type"] == "veg"
        menu = await m.call("get_menu", restaurant_id=dish["restaurant_id"])
        assert menu["ok"] and menu["dishes"]
        c = await m.call("add_to_cart", dish_id=dish["id"], quantity=2)
        assert c["ok"] and c["total"] == dish["price"] * 2
        assert (await m.call("view_cart"))["items"][0]["quantity"] == 2
        bad = await m.call("place_order", confirmation_id="cnf_fake")
        assert not bad["ok"] and bad["error_code"] == "CONFIRMATION_INVALID"
        p = await m.call("preview_order")
        assert p["ok"] and p["confirmation_id"].startswith("cnf_") and p["expires_at"]
        o = await m.call("place_order", confirmation_id=p["confirmation_id"])
        assert o["ok"] and o["order"]["status"] == "PLACED"
        again = await m.call("place_order", confirmation_id=p["confirmation_id"])
        assert again["error_code"] == "ALREADY_USED"
        await asyncio.sleep(1.5)  # SIM_SPEED=1000 in tests
        t = await m.call("track_order", order_id=o["order"]["id"])
        assert t["ok"] and t["order"]["status"] == "DELIVERED"
        assert (await m.call("cancel_order", order_id=o["order"]["id"]))["error_code"] == "CANCEL_NOT_ALLOWED"


async def test_guardrails_through_mcp_and_isolation(server):
    async with Session(server, await mint(server, diet="veg")) as a, Session(server, await mint(server, diet="nonveg")) as b:
        r = await a.call("search_restaurants", query="chicken", include_unsafe=True)
        nonveg = next((d for x in r["restaurants"] for d in x["matching_dishes"] if d["veg_type"] != "veg"), None)
        if nonveg:
            assert not nonveg["safe_for_you"]
            blocked = await a.call("add_to_cart", dish_id=nonveg["id"])
            assert blocked["error_code"] == "DIET_VIOLATION" and blocked["details"]["suggestions"]
        d = (await b.call("search_restaurants"))["restaurants"][0]["matching_dishes"][0]
        await b.call("add_to_cart", dish_id=d["id"])
        assert (await a.call("view_cart"))["items"] == []  # no leakage between concurrent users
        pb = await b.call("preview_order")
        assert (await a.call("place_order", confirmation_id=pb["confirmation_id"]))["error_code"] == "CONFIRMATION_INVALID"


async def test_no_tool_accepts_an_address(server):
    async with Session(server, await mint(server)) as m:
        for t in (await m.s.list_tools()).tools:
            assert not any("address" in k.lower() for k in t.inputSchema.get("properties", {})), t.name
