"""MCP client used by Genie: same tools, same guardrails, authenticated with the user's own bearer token."""
import json
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client


class Toolbox:
    def __init__(self, session: ClientSession) -> None:
        self.session = session
        self.openai_tools: list[dict[str, Any]] = []

    async def load(self) -> None:
        self.openai_tools = [{"type": "function", "function": {"name": t.name, "description": t.description or "",
                                                               "parameters": t.inputSchema}}
                             for t in (await self.session.list_tools()).tools]

    async def call(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        res = await self.session.call_tool(name, args)
        if res.structuredContent is not None:
            return dict(res.structuredContent)
        text = "".join(getattr(c, "text", "") for c in res.content)
        try:
            return json.loads(text)
        except ValueError:  # protocol-level validation errors arrive as plain text
            return {"ok": False, "error_code": "TOOL_ERROR", "message": text[:500]}


@asynccontextmanager
async def connect(url: str, token: str) -> AsyncIterator[Toolbox]:
    async with streamablehttp_client(url, headers={"Authorization": f"Bearer {token}"}, timeout=30) as (r, w, _):
        async with ClientSession(r, w) as s:
            await s.initialize()
            tb = Toolbox(s)
            await tb.load()
            yield tb
