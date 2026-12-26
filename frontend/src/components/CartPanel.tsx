import { useState } from "react";
import { api } from "../lib/api";
import type { Cart, Order } from "../types";
import OrderTracker from "./OrderTracker";

export default function CartPanel({ cart, budget, order, onCloseOrder, onCart }: { cart: Cart | null; budget: number; order?: Order | null; onCloseOrder?: () => void; onCart: (c: Cart) => void }) {
  const empty = !cart || cart.items.length === 0;
  const [removing, setRemoving] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const remove = async (id: string) => {
    setRemoving(id); setErr("");
    try { onCart(await api<Cart>(`/api/cart/items/${encodeURIComponent(id)}`, { method: "DELETE" })); }
    catch (x) { setErr((x as Error).message); } finally { setRemoving(null); }
  };
  return (
    <aside className="h-full space-y-4 overflow-y-auto bg-white p-4">
      {order && (
        <div><h3 className="mb-2 text-lg font-bold">Live order</h3><OrderTracker key={order.id} order={order} onClose={onCloseOrder} /></div>
      )}
      <div>
        <h3 className="mb-2 text-lg font-bold">🛒 Your cart</h3>
        {empty ? <p className="text-sm text-stone-500">Empty. Ask Genie for something tasty.</p> : (
          <>
            <p className="mb-2 text-sm font-semibold text-brand-dark">{cart!.restaurant?.name}</p>
            <ul className="divide-y text-sm">
              {cart!.items.map((i) => (
                <li key={i.dish_id} className="flex items-center gap-2 py-1.5">
                  <span className="min-w-0 flex-1">{i.quantity} × {i.name}<br /><span className="text-xs text-stone-400">₹{i.unit_price} each</span></span>
                  <span>₹{i.line_total}</span>
                  <button type="button" onClick={() => void remove(i.dish_id)} disabled={removing === i.dish_id} aria-label={`Remove ${i.name} from cart`} title="Remove"
                    className="rounded-full p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 14h10l1-14" /><path d="M10 11v6M14 11v6" /></svg>
                  </button>
                </li>
              ))}
            </ul>
            {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
            <div className="mt-3 flex justify-between text-base font-bold"><span>Total</span><span>₹{cart!.total}</span></div>
            <div className="mt-1 flex justify-between text-xs text-stone-500">
              <span>Budget ₹{cart!.budget ?? budget}</span>{cart!.eta_minutes != null && <span>ETA ~{cart!.eta_minutes} min</span>}
            </div>
            {cart!.warnings.map((w) => (
              <p key={w.code} className={`mt-2 rounded px-2 py-1 text-xs ${w.code === "OVER_BUDGET" || w.code === "UNSAFE_ITEMS" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{w.message}</p>
            ))}
          </>
        )}
      </div>
    </aside>
  );
}
