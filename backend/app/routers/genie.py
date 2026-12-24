from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from ..agent.genie import run_turn
from ..db import get_db
from ..security import current_user
from ..services.memory import build_memory

router = APIRouter(prefix="/api/genie", tags=["genie"])
_bearer = HTTPBearer(auto_error=False)


class ChatIn(BaseModel):
    conversation_id: str | None = None
    message: str = Field(min_length=1, max_length=2000)


@router.post("/chat")
async def chat(body: ChatIn, user: dict[str, Any] = Depends(current_user),
               creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> EventSourceResponse:
    """SSE events: conversation, token, tool_call, tool_result, cart_update, preview, order_update, done, error."""
    assert creds is not None  # current_user already rejected a missing token
    return EventSourceResponse(run_turn(user, creds.credentials, body.conversation_id, body.message),
                               headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache"}, ping=15)


@router.get("/conversations")
async def conversations(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    rows = await get_db().conversations.find({"user_id": user["_id"]}).sort("updated_at", -1).to_list(20)
    return {"conversations": [{"id": c["_id"], "updated_at": c.get("updated_at"), "turns": c["turn"]} for c in rows]}


@router.get("/conversations/{conv_id}")
async def conversation(conv_id: str, user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    c = await get_db().conversations.find_one({"_id": conv_id, "user_id": user["_id"]})
    if not c:
        raise HTTPException(404, "Conversation not found")
    shown = [{"role": m["role"], "content": m["content"]} for m in c["messages"] if m["role"] in ("user", "assistant") and m.get("content")]
    return {"id": c["_id"], "messages": shown, "tool_log": c["tool_log"], "turn": c["turn"]}


@router.get("/memory")
async def memory(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
    return await build_memory(get_db(), user["_id"])
