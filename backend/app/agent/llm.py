"""Streaming client for any OpenAI-compatible /chat/completions endpoint (Groq, OpenRouter, Gemini, ...)."""
import asyncio
import json
from dataclasses import dataclass, field
from typing import Any, AsyncIterator

import httpx

from ..config import get_settings


@dataclass
class LLMResult:
    content: str = ""
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    prompt_tokens: int = 0
    completion_tokens: int = 0


class LLMError(Exception):
    pass


async def stream_chat(messages: list[dict[str, Any]], tools: list[dict[str, Any]], out: LLMResult) -> AsyncIterator[str]:
    """Yields text deltas; fills `out` with the assembled message, tool calls and usage when exhausted."""
    s = get_settings()
    if not s.llm_api_key:
        raise LLMError("LLM_API_KEY is not configured on the server")
    body = {"model": s.llm_model, "messages": messages, "tools": tools, "tool_choice": "auto", "temperature": 0.2,
            "stream": True, "stream_options": {"include_usage": True}}
    headers = {"Authorization": f"Bearer {s.llm_api_key}"}
    calls: dict[int, dict[str, Any]] = {}
    async with httpx.AsyncClient(timeout=httpx.Timeout(s.llm_timeout_seconds, connect=15)) as client:
        for attempt in range(4):
            async with client.stream("POST", f"{s.llm_base_url.rstrip('/')}/chat/completions", json=body, headers=headers) as r:
                if r.status_code in (429, 500, 502, 503) and attempt < 3:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                if r.status_code >= 400:
                    raise LLMError(f"LLM HTTP {r.status_code}: {(await r.aread()).decode()[:300]}")
                async for line in r.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    payload = line[5:].strip()
                    if payload == "[DONE]":
                        break
                    chunk = json.loads(payload)
                    if chunk.get("usage"):
                        out.prompt_tokens = chunk["usage"].get("prompt_tokens", 0)
                        out.completion_tokens = chunk["usage"].get("completion_tokens", 0)
                    for ch in chunk.get("choices", []):
                        delta = ch.get("delta") or {}
                        if delta.get("content"):
                            out.content += delta["content"]
                            yield delta["content"]
                        for tc in delta.get("tool_calls") or []:
                            c = calls.setdefault(tc.get("index", 0), {"id": "", "name": "", "arguments": ""})
                            c["id"] = tc.get("id") or c["id"]
                            if tc.get("extra_content"):  # Gemini 3 thought signatures must be echoed back with the tool call
                                c["extra"] = tc["extra_content"]
                            f = tc.get("function") or {}
                            c["name"] += f.get("name") or ""
                            c["arguments"] += f.get("arguments") or ""
                break
    out.tool_calls = [{"id": c["id"] or f"call_{i}", "type": "function",
                       "function": {"name": c["name"], "arguments": c["arguments"] or "{}"},
                       **({"extra_content": c["extra"]} if c.get("extra") else {})} for i, c in sorted(calls.items())]
    if not out.prompt_tokens:
        out.prompt_tokens = sum(len(json.dumps(m)) for m in messages) // 4
        out.completion_tokens = (len(out.content) + sum(len(c["function"]["arguments"]) for c in out.tool_calls)) // 4
