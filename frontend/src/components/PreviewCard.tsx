import type { Preview } from "../types";

export default function PreviewCard({ p, onSend, disabled }: { p: Preview; onSend: (t: string) => void; disabled: boolean }) {
  return (
    <div className="mt-2 rounded-xl border-2 border-brand bg-white p-3 shadow-sm">
      <div className="flex items-baseline justify-between">
        <h4 className="font-bold">{p.restaurant?.name}</h4>
        <span className="text-xs text-stone-500">ETA ~{p.eta_minutes} min</span>
      </div>
      <ul className="my-2 divide-y text-sm">
        {p.items.map((i) => (
          <li key={i.dish_id} className="flex justify-between py-1"><span>{i.quantity} × {i.name}</span><span>₹{i.line_total}</span></li>
        ))}
      </ul>
      <div className="flex justify-between font-bold"><span>Total</span><span>₹{p.total}</span></div>
      {p.delivery_address && <p className="mt-1 text-xs text-stone-500">📍 {p.delivery_address}{p.recipient ? ` — for ${p.recipient.name}, ${p.recipient.phone}` : ""}</p>}
      {p.warnings.map((w) => <p key={w.code} className="mt-1 rounded bg-amber-100 px-2 py-1 text-xs text-amber-800">⚠️ {w.message}</p>)}
      <div className="mt-3 flex gap-2">
        <button disabled={disabled} onClick={() => onSend("yes")} className="flex-1 rounded-lg bg-brand py-1.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Confirm</button>
        <button disabled={disabled} onClick={() => onSend("I want to change something")} className="flex-1 rounded-lg border border-stone-300 py-1.5 hover:bg-stone-50 disabled:opacity-50">Change</button>
      </div>
    </div>
  );
}
