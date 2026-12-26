"""FastAPI app: REST commerce API + MCP server at /mcp + Genie agent."""
import asyncio
import logging
from contextlib import AsyncExitStack, asynccontextmanager
from typing import Any, AsyncIterator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

try:  # trust the OS certificate store (corporate TLS-inspecting proxies); harmless elsewhere
    import truststore
    truststore.inject_into_ssl()
except ImportError:
    pass

from .config import get_settings
from .db import ensure_indexes, get_db
from .errors import ServiceError
from .routers import auth, cart, eval_token, orders, profile, restaurants
from .services import simulator

logging.basicConfig(level=logging.INFO, format='{"t":"%(asctime)s","lvl":"%(levelname)s","log":"%(name)s","msg":"%(message)s"}')


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    s = get_settings()
    db = get_db()
    await ensure_indexes(db)
    if s.seed_on_start:
        from scripts.seed import seed
        await seed(db)
    async with AsyncExitStack() as stack:
        await stack.enter_async_context(app.state.mcp.session_manager.run())
        sim = asyncio.create_task(simulator.run(db))  # resumes non-terminal orders from persisted next_status_at
        try:
            yield
        finally:
            sim.cancel()


def create_app() -> FastAPI:
    app = FastAPI(title="Twiggy Commerce API + MCP", version="1.0.0", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_list, allow_methods=["*"], allow_headers=["*"],
                       expose_headers=["Mcp-Session-Id", "WWW-Authenticate"])

    @app.exception_handler(ServiceError)
    async def _svc(_: Request, e: ServiceError) -> JSONResponse:
        return JSONResponse(e.to_dict(), status_code=e.status)

    @app.get("/healthz")
    async def healthz() -> dict[str, Any]:
        return {"status": "ok", "restaurants": await get_db().restaurants.count_documents({})}

    for r in (auth, profile, eval_token, restaurants, cart, orders):
        app.include_router(r.router)
    from .routers import genie
    app.include_router(genie.router)
    from .mcp_server.server import mount_mcp
    mount_mcp(app)
    return app


app = create_app()
