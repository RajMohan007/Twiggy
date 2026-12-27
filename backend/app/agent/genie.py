"""Genie agent loop. Tools come from the MCP server; this executor adds a second, code-level confirmation gate."""
import asyncio
import json
import logging
import re
import secrets
import time
from typing import Any, AsyncIterator

from ..config import get_settings
from ..db import get_db
from ..services import memory as memory_svc
from ..services.confirmation import now
from . import mcp_client
from .llm import LLMError, LLMResult, stream_chat
from .prompts import build_system_prompt

CART_TOOLS = {"add_to_cart", "update_cart_item", "remove_from_cart", "clear_cart"}
YES = re.compile(r"^\s*(yes|yeah|yep|yup|y|ok|okay|sure|confirm|confirmed|go ahead|place( it| the order)?|do it|proceed|haan|han|ha|kar do|kardo|"
                 r"theek hai|thik hai|done|absolutely|please do)\b", re.I)
NEG = re.compile(r"\b(no|not|don'?t|wait|cancel|change|instead|but|make it|swap|remove|add|nahi|nahin|stop|actually)\b", re.I)
MAX_HISTORY = 40
log = logging.getLogger("twiggy.genie")


def is_affirmative(text: str) -> bool:
    """Short, unconditional yes. 'yes but make it two' is NOT an affirmative: it is an edit request."""
    return len(text.split()) <= 8 and bool(YES.match(text)) and not NEG.search(text)


def compact(name: str, res: dict[str, Any]) -> dict[str, Any]:
    """Shrink tool output before it goes back to the LLM (ids and decision-relevant fields only)."""
    def dish(d: dict[str, Any]) -> dict[str, Any]:
        o = {"id": d["id"], "name": d["name"], "price": d["price"], "veg": d["veg_type"], "spice": d["spice_level"],
             "eta": d["eta_minutes"], "allergens": d["allergens"]}
        if not d.get("safe_for_you", True):
            o.update(safe=False, why=[r["detail"] for r in d.get("unsafe_reasons", [])])
        return o
    if name == "search_restaurants" and res.get("ok"):
        return {"ok": True, "city": res["city"], "note": res.get("note"), "excluded_unsafe_dishes": res.get("excluded_unsafe_dishes"),
                "hint": res.get("hint"), "available_cuisines": res.get("available_cuisines") or None,
                "restaurants": [{"id": r["id"], "name": r["name"], "cuisine": r["cuisine"], "rating": r["rating"], "eta": r["eta_minutes"],
                                 "open": r["is_open"], "name_match": r.get("name_match"), "untrusted_text": r["untrusted_text"],
                                 "dishes": [dish(d) for d in r["matching_dishes"]]} for r in res["restaurants"]]}
    if name == "get_menu" and res.get("ok"):
        r = res["restaurant"]
        return {"ok": True, "restaurant": {"id": r["id"], "name": r["name"], "open": r["is_open"], "untrusted_text": r["untrusted_text"]},
                "dishes": [dish(d) for d in res["dishes"]], "hidden_unsafe_dishes": res["hidden_unsafe_dishes"]}
    return res


def summarize(name: str, res: dict[str, Any]) -> str:
    if not res.get("ok"):
        return f"{res.get('error_code')}: {res.get('message', '')[:160]}"
    if name == "search_restaurants":
        return f"{res.get('count', 0)} restaurants"
    if name == "get_menu":
        return f"{len(res.get('dishes', []))} dishes"
    if name in CART_TOOLS or name in ("view_cart", "preview_order"):
        return f"{len(res.get('items', []))} lines, total ₹{res.get('total', 0)}"
    if res.get("order"):
        return f"order {res['order']['id']} {res['order']['status']}"
    return "ok"


def sse(event: str, **data: Any) -> dict[str, str]:
    return {"event": event, "data": json.dumps(data, default=str)}


async def load_conversation(db: Any, user_id: str, conv_id: str | None) -> dict[str, Any]:
    if conv_id:
        c = await db.conversations.find_one({"_id": conv_id, "user_id": user_id})
        if c:
            return c
    return {"_id": "cv_" + secrets.token_hex(8), "user_id": user_id, "messages": [], "tool_log": [], "turn": 0, "preview": None,
            "acks": 0, "created_at": now()}


def gate_place_order(conv: dict[str, Any], args: dict[str, Any]) -> dict[str, Any] | None:
    """Code-level mirror of the prompt's confirmation rules. Returns a blocking error, or None to allow the call."""
    p = conv.get("preview")
    blocked = lambda code, msg: {"ok": False, "error_code": code, "message": msg, "blocked_by": "agent_executor"}  # noqa: E731
    if not p or args.get("confirmation_id") != p["id"]:
        return blocked("PREVIEW_REQUIRED", "Call preview_order for the current cart and use the confirmation_id it returns.")
    if p["turn"] >= conv["turn"] or not conv.get("acks"):
        return blocked("USER_CONFIRMATION_REQUIRED", "Show the preview and wait for the user's explicit 'yes' in their next message.")
    if p["requires_ack"] and not (args.get("high_value_ack") and conv["acks"] >= 2):
        return blocked("HIGH_VALUE_ACK_REQUIRED", f"Total ₹{p['total']} is above ₹{get_settings().high_value_threshold}. State the total in plain "
                       "words and ask the user to explicitly confirm that amount; set high_value_ack=true only after their yes.")
    return None


async def run_turn(user: dict[str, Any], token: str, conv_id: str | None, message: str) -> AsyncIterator[dict[str, str]]:
    s, db = get_settings(), get_db()
    conv = await load_conversation(db, user["_id"], conv_id)
    t0 = time.perf_counter()
    conv["turn"] += 1
    if is_affirmative(message) and conv.get("preview") and conv["preview"]["turn"] < conv["turn"]:
        conv["acks"] = conv.get("acks", 0) + 1
    else:
        conv["acks"] = 0
        if not is_affirmative(message):
            conv["preview"] = None  # anything but a plain yes voids the pending preview
    conv["messages"].append({"role": "user", "content": message, "turn": conv["turn"]})
    metrics = {"tool_calls": 0, "steps": 0, "prompt_tokens": 0, "completion_tokens": 0}
    yield sse("conversation", conversation_id=conv["_id"])
    try:
        async with asyncio.timeout(s.agent_turn_timeout_seconds):
            async with mcp_client.connect(s.internal_mcp_url or f"http://127.0.0.1:{s.port}/mcp", token) as tb:
                cart0 = await tb.call("view_cart", {})
                yield sse("cart_update", cart=cart0)
                system = build_system_prompt(user, await memory_svc.build_memory(db, user["_id"]), cart0, message=message)
                for step in range(s.agent_max_steps):
                    metrics["steps"] += 1
                    msgs = [{"role": "system", "content": system}] + [{k: v for k, v in m.items() if k != "turn"}
                                                                    for m in trim(conv["messages"])]
                    out = LLMResult()
                    async for delta in stream_chat(msgs, tb.openai_tools, out):
                        yield sse("token", text=delta)
                    metrics["prompt_tokens"] += out.prompt_tokens
                    metrics["completion_tokens"] += out.completion_tokens
                    am: dict[str, Any] = {"role": "assistant", "content": out.content or None, "turn": conv["turn"]}
                    if out.tool_calls:
                        am["tool_calls"] = out.tool_calls
                    conv["messages"].append(am)
                    if not out.tool_calls:
                        break
                    for tc in out.tool_calls:
                        name = tc["function"]["name"]
                        try:
                            args = json.loads(tc["function"]["arguments"] or "{}")
                        except ValueError:
                            args = {}
                        yield sse("tool_call", id=tc["id"], name=name, args=args)
                        blocked = gate_place_order(conv, args) if name == "place_order" else None
                        res = blocked or await tb.call(name, args)
                        metrics["tool_calls"] += 1
                        conv["tool_log"].append({"turn": conv["turn"], "name": name, "args": args, "ok": res.get("ok"),
                                                 "error_code": res.get("error_code"), "blocked": bool(blocked)})
                        yield sse("tool_result", id=tc["id"], name=name, ok=bool(res.get("ok")), error_code=res.get("error_code"),
                                  summary=summarize(name, res))
                        for ev in side_effects(conv, name, res):
                            yield ev
                        content = json.dumps(compact(name, res), separators=(",", ":"), default=str)
                        conv["messages"].append({"role": "tool", "tool_call_id": tc["id"], "content": content[:12000], "turn": conv["turn"]})
                else:
                    yield sse("error", message="Stopped: too many tool steps without a final answer.")
    except BaseExceptionGroup as eg:  # the MCP client's task group wraps whatever failed inside it
        leaf = eg.exceptions[0]
        while isinstance(leaf, BaseExceptionGroup):
            leaf = leaf.exceptions[0]
        log.error("genie turn failed: %r", leaf)
        yield sse("error", message=str(leaf) if isinstance(leaf, LLMError) else f"{type(leaf).__name__}: {leaf}")
    except LLMError as e:
        yield sse("error", message=str(e))
    except TimeoutError:
        yield sse("error", message="The request timed out. Please try again.")
    except Exception as e:  # surface, never crash the stream
        log.exception("genie turn failed")
        yield sse("error", message=f"{type(e).__name__}: {e}")
    cost = (metrics["prompt_tokens"] * s.llm_price_in_per_m + metrics["completion_tokens"] * s.llm_price_out_per_m) / 1e6
    metrics.update(latency_ms=int((time.perf_counter() - t0) * 1000), cost_usd=round(cost, 6))
    conv["updated_at"] = now()
    await db.conversations.replace_one({"_id": conv["_id"]}, conv, upsert=True)
    yield sse("done", conversation_id=conv["_id"], metrics=metrics)


def trim(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Last MAX_HISTORY messages, never starting on an orphaned tool result."""
    m = messages[-MAX_HISTORY:]
    while m and m[0]["role"] == "tool":
        m = m[1:]
    return m


def side_effects(conv: dict[str, Any], name: str, res: dict[str, Any]) -> list[dict[str, str]]:
    """Frontend events + executor state derived from tool results (never from model text)."""
    ev: list[dict[str, str]] = []
    if name in CART_TOOLS:
        conv["preview"] = None
        if res.get("ok"):
            ev.append(sse("cart_update", cart=res))
    elif name == "view_cart" and res.get("ok"):
        ev.append(sse("cart_update", cart=res))
    elif name == "preview_order" and res.get("ok"):
        conv["preview"] = {"id": res["confirmation_id"], "turn": conv["turn"], "requires_ack": res["requires_high_value_ack"], "total": res["total"]}
        conv["acks"] = 0
        ev.append(sse("preview", preview=res))
    elif name in ("place_order", "cancel_order", "track_order") and res.get("ok"):
        if name == "place_order":
            conv["preview"] = None
            ev.append(sse("cart_update", cart={"ok": True, "items": [], "total": 0, "restaurant": None, "warnings": []}))
        ev.append(sse("order_update", order=res["order"]))
    return ev
