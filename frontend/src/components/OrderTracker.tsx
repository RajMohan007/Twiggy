import { useEffect, useRef, useState } from "react";
import { API, getToken, parseSse } from "../lib/api";
import type { Order } from "../types";
import riderUrl from "../assets/rider.png";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const SHORT = ["Placed", "Accepted", "Preparing", "On the way", "Delivered"];
const INFO: Record<string, { icon: string; title: string; sub: string }> = {
  PLACED: { icon: "🧾", title: "Order placed", sub: "Waiting for the restaurant to accept" },
  ACCEPTED: { icon: "👍", title: "Order accepted", sub: "The kitchen has your order" },
  PREPARING: { icon: "👨‍🍳", title: "Preparing your food", sub: "Freshly made, just for you" },
  OUT_FOR_DELIVERY: { icon: "🛵", title: "On the way", sub: "Your rider is heading to you" },
  DELIVERED: { icon: "🎉", title: "Delivered", sub: "Enjoy your meal!" },
  CANCELLED: { icon: "❌", title: "Order cancelled", sub: "" },
};
const RIDE_FROM = 3, RIDE_TO = 86; // rider position (%) on the bar: starts only once the order is on the way

/** Subscribes to the order's SSE stream and returns the live order plus a smoothly counting-down ETA. */
function useLiveOrder(initial: Order) {
  const [order, setOrder] = useState(initial);
  const [tick, setTick] = useState(0);
  const at = useRef(Date.now());
  useEffect(() => {
    const ctl = new AbortController();
    (async () => {
      try {
        const r = await fetch(`${API}/api/orders/${initial.id}/stream`, { headers: { Authorization: `Bearer ${getToken()}` }, signal: ctl.signal });
        if (r.ok && r.body) for await (const ev of parseSse(r.body)) if (ev.event === "order_update") { at.current = Date.now(); setOrder(ev.data); }
      } catch { /* stream closed or aborted */ }
    })();
    return () => ctl.abort();
  }, [initial.id]);
  const done = order.status === "DELIVERED" || order.status === "CANCELLED";
  useEffect(() => { if (done) return; const t = setInterval(() => setTick((x) => x + 1), 1000); return () => clearInterval(t); }, [done]);
  void tick;
  const total = order.seconds_to_delivery ?? 0;
  const frac = total > 0 ? Math.max(0, 1 - (Date.now() - at.current) / 1000 / total) : 0;
  const minutes = done ? 0 : Math.max(1, Math.ceil(order.eta_remaining_minutes * frac));
  return { order, minutes, since: (Date.now() - at.current) / 1000 };
}

/** One-line status for the chat. The animated tracker lives in the cart panel. */
/** What is happening before the rider leaves: waiting, cooking (steam) and then packing. */
function KitchenScene({ status, packing }: { status: string; packing: boolean }) {
  if (status === "PREPARING" && !packing) return (
    <div className="flex h-full items-end justify-center gap-3" key="cook">
      <div className="relative"><span className="absolute -top-1 left-1 flex gap-1.5" aria-hidden>
        {[0, 0.4, 0.8].map((d) => <span key={d} className="h-2 w-2 animate-[steam_1.4s_ease-out_infinite] rounded-full bg-stone-300" style={{ animationDelay: `${d}s` }} />)}</span>
        <span className="block origin-bottom animate-[wiggle_0.7s_ease-in-out_infinite] text-4xl">🍳</span></div>
      <span className="pb-1 text-xs font-medium text-stone-500">Cooking…</span>
    </div>
  );
  if (status === "PREPARING") return (
    <div className="flex h-full items-end justify-center gap-3" key="pack">
      <div className="relative flex w-14 justify-center"><span className="absolute -top-2 animate-[drop_1s_ease-in_infinite] text-2xl">🍛</span><span className="text-4xl">📦</span></div>
      <span className="pb-1 text-xs font-medium text-stone-500">Packing your order…</span>
    </div>
  );
  return (
    <div className="flex h-full items-end justify-center gap-3" key={status}>
      <span className="animate-bounce text-4xl">{status === "ACCEPTED" ? "👨‍🍳" : "🧾"}</span>
      <span className="pb-1 text-xs font-medium text-stone-500">{status === "ACCEPTED" ? "Kitchen is getting ready…" : "Waiting for the restaurant…"}</span>
    </div>
  );
}

function Compact({ order, minutes }: { order: Order; minutes: number }) {
  const info = INFO[order.status] ?? INFO.PLACED;
  const live = order.status !== "DELIVERED" && order.status !== "CANCELLED";
  return (
    <div className="mt-2 flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm shadow-sm" aria-live="polite">
      <span className="text-xl" aria-hidden>{info.icon}</span>
      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{info.title} · {order.restaurant.name}</p>
        <p className="text-xs text-stone-500">{live ? `~${minutes} min left · live tracking is in the cart panel` : `Order ${order.id} · ₹${order.total}`}</p></div>
    </div>
  );
}

/** Order status card. `compact` = plain text line (chat); default = progress bar with the rider (cart panel, orders page). */
export default function OrderTracker({ order: initial, onClose, compact = false }: { order: Order; onClose?: () => void; compact?: boolean }) {
  const { order, minutes, since } = useLiveOrder(initial);
  const [pos, setPos] = useState(RIDE_FROM);
  const stageTotal = useRef(0);
  const lastStatus = useRef("");
  if (lastStatus.current !== order.status) { lastStatus.current = order.status; stageTotal.current = order.stage_seconds_left ?? 0; }
  const status = order.status;
  const cancelled = status === "CANCELLED", delivered = status === "DELIVERED", riding = status === "OUT_FOR_DELIVERY";
  const idx = STEPS.indexOf(status);
  const secs = Math.max(2, order.stage_seconds_left ?? 6);
  useEffect(() => {
    if (riding) { setPos(RIDE_FROM); const f = requestAnimationFrame(() => requestAnimationFrame(() => setPos(RIDE_TO))); return () => cancelAnimationFrame(f); }
    setPos(delivered ? RIDE_TO : RIDE_FROM);
  }, [status, riding, delivered]);
  if (compact) return <Compact order={order} minutes={minutes} />;

  const packing = status === "PREPARING" && stageTotal.current > 0 && since > stageTotal.current * 0.55;
  const info = status === "PREPARING" && packing ? { icon: "📦", title: "Packing your order", sub: "Sealing it up so it stays hot" } : INFO[status] ?? INFO.PLACED;
  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white text-sm shadow-sm" aria-live="polite">
      <div className={`flex items-center justify-between px-4 py-2 ${cancelled ? "bg-red-50" : delivered ? "bg-green-50" : "bg-brand-light"}`}>
        <div className="min-w-0"><p className="truncate font-semibold">{order.restaurant.name}</p><p className="text-xs text-stone-500">Order {order.id} · ₹{order.total}</p></div>
        {onClose && (delivered || cancelled) && <button type="button" onClick={onClose} aria-label="Dismiss" className="rounded-full px-2 text-lg text-stone-500 hover:bg-white">×</button>}
      </div>
      <div className={`px-4 pt-3 ${delivered ? "pb-3" : "pb-4"}`}>
        <div className="flex items-center gap-2">
          <span className="text-2xl" aria-hidden>{info.icon}</span>
          <div><p className="font-bold">{info.title}</p>{info.sub && <p className="text-xs text-stone-500">{info.sub}</p>}</div>
          {!cancelled && !delivered && <p className="ml-auto text-right"><span className="text-lg font-extrabold text-brand-dark">{minutes}</span><span className="block text-[10px] uppercase text-stone-500">min left</span></p>}
        </div>

        {!cancelled && !riding && !delivered && <div className="mt-3 h-16 rounded-xl bg-orange-50 px-3 pt-2" aria-hidden><KitchenScene status={status} packing={packing} /></div>}
        {riding && (
          <div className="mt-4 flex items-end gap-2" aria-hidden>
            <span className="pb-0.5 text-xl">🍽️</span>
            <div className="relative h-14 flex-1">
              <div className="absolute inset-x-0 bottom-1 h-2.5 overflow-hidden rounded-full bg-stone-200">
                <div className="h-full rounded-full bg-brand" style={{ width: `${pos}%`, transition: riding ? `width ${secs}s linear` : "width 0.8s ease-out" }} />
              </div>
              <div className="absolute bottom-1 -translate-x-1/2" style={{ left: `${pos}%`, transition: riding ? `left ${secs}s linear` : "left 0.8s ease-out" }}>
                <img src={riderUrl} alt="" draggable={false} className={`block h-11 w-auto max-w-none ${riding ? "animate-[bob_0.45s_ease-in-out_infinite]" : ""}`} />
              </div>
            </div>
            <span className="pb-0.5 text-xl">🏠</span>
          </div>
        )}

        {!cancelled && !delivered && (
          <ol className="mt-4">
            {STEPS.map((s, i) => {
              const last = i === STEPS.length - 1;
              return (
                <li key={s} className="relative flex gap-3 pb-3 last:pb-0">
                  {/* vertical connector from this dot down to the next one */}
                  {!last && <span aria-hidden className={`absolute left-2.5 top-5 h-full w-0.5 -translate-x-1/2 ${i < idx ? "bg-green-500" : "bg-stone-200"}`} />}
                  <span className={`relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] text-white ${i <= idx ? "bg-green-500" : "bg-stone-300"} ${i === idx ? "ring-4 ring-green-200" : ""}`}>{i <= idx ? "✓" : ""}</span>
                  <p className={`pt-0.5 text-xs leading-tight ${i === idx ? "font-bold text-stone-800" : i < idx ? "font-semibold text-stone-700" : "text-stone-400"}`}>{SHORT[i]}</p>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
