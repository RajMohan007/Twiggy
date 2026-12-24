import type { Cart } from "../types";

export default function CartPanel({ cart, budget }: { cart: Cart | null; budget: number }) {
  const empty = !cart || cart.items.length === 0;
  return (
    <aside className="h-full overflow-y-auto bg-white p-4">
      <h3 className="mb-2 text-lg font-bold">🛒 Your cart</h3>
      {empty ? <p className="text-sm text-stone-500">Empty. Ask Genie for something tasty.</p> : (
        <>
          <p className="mb-2 text-sm font-semibold text-brand-dark">{cart!.restaurant?.name}</p>
          <ul className="divide-y text-sm">
            {cart!.items.map((i) => (
              <li key={i.dish_id} className="flex justify-between py-1.5">
                <span>{i.quantity} × {i.name}<br /><span className="text-xs text-stone-400">₹{i.unit_price} each</span></span><span>₹{i.line_total}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-between text-base font-bold"><span>Total</span><span>₹{cart!.total}</span></div>
          <div className="mt-1 flex justify-between text-xs text-stone-500">
            <span>Budget ₹{cart!.budget ?? budget}</span>{cart!.eta_minutes != null && <span>ETA ~{cart!.eta_minutes} min</span>}
          </div>
          {cart!.warnings.map((w) => (
            <p key={w.code} className={`mt-2 rounded px-2 py-1 text-xs ${w.code === "OVER_BUDGET" || w.code === "UNSAFE_ITEMS" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{w.message}</p>
          ))}
        </>
      )}
    </aside>
  );
}
