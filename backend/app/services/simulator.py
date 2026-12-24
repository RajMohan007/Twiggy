"""Order lifecycle simulator. State lives in Mongo (`next_status_at`), so it survives restarts by construction."""
import asyncio
import logging
from datetime import timedelta
from typing import Any

from ..config import get_settings
from .confirmation import now
from .order_service import FLOW

log = logging.getLogger("twiggy.simulator")


async def tick(db: Any) -> int:
    """Advance every order whose next step is due. Conditional update => safe against cancel races."""
    s = get_settings()
    advanced = 0
    due = await db.orders.find({"status": {"$in": FLOW[:-1]}, "next_status_at": {"$lte": now()}}).to_list(200)
    for o in due:
        nxt = FLOW[FLOW.index(o["status"]) + 1]
        t = now()
        upd: dict[str, Any] = {"status": nxt}
        upd["next_status_at"] = None if nxt == "DELIVERED" else t + timedelta(seconds=s.step_seconds[FLOW.index(nxt)] / s.sim_speed)
        res = await db.orders.find_one_and_update({"_id": o["_id"], "status": o["status"]},
                                                  {"$set": upd, "$push": {"status_history": {"status": nxt, "at": t}}})
        advanced += bool(res)
    return advanced


async def run(db: Any, interval: float = 0.25) -> None:
    while True:
        try:
            await tick(db)
        except asyncio.CancelledError:
            raise
        except Exception:  # keep the loop alive; the next tick retries
            log.exception("simulator tick failed")
        await asyncio.sleep(interval)
