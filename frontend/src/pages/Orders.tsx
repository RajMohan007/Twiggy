import { useEffect, useState } from "react";
import { api } from "../lib/api";
import OrderTracker from "../components/OrderTracker";
import { PageLoader } from "../components/Loader";
import type { Order } from "../types";

const BADGE: Record<string, string> = {
  DELIVERED: "bg-green-100 text-green-800", CANCELLED: "bg-red-100 text-red-800",
  PLACED: "bg-amber-100 text-amber-800", ACCEPTED: "bg-amber-100 text-amber-800", PREPARING: "bg-amber-100 text-amber-800", OUT_FOR_DELIVERY: "bg-blue-100 text-blue-800",
};
const label = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

export default function Orders({ onChat }: { onChat: () => void }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { api<{ orders: Order[] }>("/api/orders").then((r) => setOrders(r.orders)).catch((e) => setErr((e as Error).message)); }, []);
  if (err) return <p className="p-6 text-red-600">{err}</p>;
  if (!orders) return <PageLoader text="Loading your orders" />;
  const live = orders.filter((o) => !["DELIVERED", "CANCELLED"].includes(o.status));
  const past = orders.filter((o) => ["DELIVERED", "CANCELLED"].includes(o.status));
  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 pb-8">
      <header><h2 className="text-xl font-bold">Your orders</h2><p className="text-sm text-stone-500">Everything you've ordered through Twiggy.</p></header>
      {orders.length === 0 && (
        <div className="rounded-2xl bg-white p-8 text-center shadow-sm"><p className="text-4xl">🍽️</p><p className="mt-2 font-semibold">No orders yet</p>
          <p className="text-sm text-stone-500">Ask Genie for something tasty and it will show up here.</p>
          <button onClick={onChat} className="mt-4 rounded-lg bg-brand px-5 py-2 font-semibold text-white hover:bg-brand-dark">Chat with Genie</button></div>
      )}
      {live.length > 0 && <section className="space-y-3"><h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">In progress</h3>{live.map((o) => <OrderTracker key={o.id} order={o} />)}</section>}
      {past.length > 0 && (
        <section className="space-y-3"><h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Past orders</h3>
          {past.map((o) => (
            <article key={o.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-semibold">{o.restaurant.name}</p><p className="text-xs text-stone-500">{when(o.placed_at)} · {o.id}</p></div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${BADGE[o.status] ?? "bg-stone-100"}`}>{label(o.status)}</span>
              </div>
              <ul className="mt-2 divide-y text-sm">
                {(o.items ?? []).map((i, k) => <li key={k} className="flex justify-between py-1"><span>{i.quantity} × {i.name}</span><span className="text-stone-600">₹{i.line_total}</span></li>)}
              </ul>
              <div className="mt-2 flex justify-between border-t pt-2 font-bold"><span>Total</span><span>₹{o.total}</span></div>
              {o.delivery_address && <p className="mt-1 text-xs text-stone-500">Delivered to {o.delivery_address.line}</p>}
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
