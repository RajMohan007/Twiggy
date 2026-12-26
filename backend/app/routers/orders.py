import asyncio
import json
from typing import Any

from fastapi import APIRouter, Depends
from sse_starlette.sse import EventSourceResponse

from ..db import get_db
from ..schemas.api import PlaceIn, PreviewIn
from ..security import current_user
from ..services import order_service

router = APIRouter(prefix="/api/orders", tags=["orders"])


@router.post("/preview")
async def preview(body: PreviewIn | None = None, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return await order_service.preview(get_db(), user, body.budget if body else None)


@router.post("", status_code=201)
async def place(body: PlaceIn, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return await order_service.place(get_db(), user, body.confirmation_id, body.high_value_ack, body.budget_ack)


@router.get("")
async def list_orders(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return {"orders": await order_service.list_orders(get_db(), user["_id"])}


@router.get("/{order_id}")
async def get_order(order_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return (await order_service.track(get_db(), user, order_id))["order"]


@router.post("/{order_id}/cancel")
async def cancel(order_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return (await order_service.cancel(get_db(), user, order_id))["order"]


@router.get("/{order_id}/stream")
async def stream(order_id: str, user: dict[str, Any] = Depends(current_user)) -> EventSourceResponse:
    """SSE: one `order_update` event per status change, then closes at a terminal state."""
    await order_service.get_order(get_db(), user["_id"], order_id)  # 404 before the stream opens

    async def gen() -> Any:
        last = None
        while True:
            o = order_service.order_view(await order_service.get_order(get_db(), user["_id"], order_id))
            if o["status"] != last:
                last = o["status"]
                yield {"event": "order_update", "data": json.dumps(o)}
            if o["status"] in order_service.TERMINAL:
                return
            await asyncio.sleep(0.25)

    return EventSourceResponse(gen())
