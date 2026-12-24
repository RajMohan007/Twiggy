import { useEffect, useState } from "react";
import { API, getToken, parseSse } from "../api";
import type { Order } from "../types";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

/** G3: subscribes to /api/orders/{id}/stream and renders the timeline inline in the chat. */
export default function OrderTracker({ order: initial }: { order: Order }) {
  const [order, setOrder] = useState(initial);
  useEffect(() => {
    const ctl = new AbortController();
    (async () => {
      try {
        const r = await fetch(`${API}/api/orders/${initial.id}/stream`, { headers: { Authorization: `Bearer ${getToken()}` }, signal: ctl.signal });
        if (r.ok && r.body) for await (const ev of parseSse(r.body)) if (ev.event === "order_update") setOrder(ev.data);
      } catch { /* stream closed or aborted */ }
    })();
    return () => ctl.abort();
  }, [initial.id]);

  const cancelled = order.status === "CANCELLED";
  const idx = STEPS.indexOf(order.status);
  return (
    <div className="mt-2 rounded-xl border bg-white p-3 text-sm shadow-sm">
      <div className="mb-2 flex justify-between"><b>Order {order.id}</b><span>₹{order.total} · {order.restaurant.name}</span></div>
      {cancelled ? <p className="text-red-600">Order cancelled</p> : (
        <ol className="flex items-center">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 flex-col items-center text-center">
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs text-white ${i <= idx ? "bg-green-500" : "bg-stone-300"} ${i === idx && idx < 4 ? "animate-pulse" : ""}`}>{i <= idx ? "✓" : i + 1}</span>
              <span className="mt-1 text-[10px] leading-tight">{s.replace(/_/g, " ").toLowerCase()}</span>
            </li>
          ))}
        </ol>
      )}
      {!cancelled && order.status !== "DELIVERED" && <p className="mt-2 text-xs text-stone-500">~{order.eta_remaining_minutes} min remaining</p>}
    </div>
  );
}
