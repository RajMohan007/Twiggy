import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type { Profile } from "../types";
import Popover from "./Popover";
import AllergenPicker from "./AllergenPicker";
import AddressPicker, { addressError, servedCity, PinIcon, type AddressValue } from "./AddressPicker";
import { tenDigits, titleCase } from "../lib/format";

const DIETS: [string, string, string][] = [
  ["anything", "🤤", "Food is my only hobby"], ["nonveg", "🍗", "Non-veg"], ["veg", "🥗", "Vegetarian"], ["eggetarian", "🍳", "Egg"], ["jain", "🥕", "Jain"],
];
const BUDGETS = [200, 500, 1000, 2000];
const chip = "flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-medium shadow-sm hover:ring-2 hover:ring-brand/40 aria-expanded:ring-2 aria-expanded:ring-brand";
const btn = "rounded-lg bg-brand px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";
const field = "w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-brand focus:outline-none";

type Save = (patch: Record<string, unknown>) => Promise<boolean>;

export default function ProfileBar({ p, onChange }: { p: Profile; onChange: (p: Profile) => void }) {
  const [err, setErr] = useState("");
  const [dialog, setDialog] = useState(false);
  const save: Save = async (patch) => {
    setErr("");
    try { onChange(await api<Profile>("/api/profile", { method: "PUT", body: JSON.stringify(patch) })); return true; }
    catch (x) { setErr((x as Error).message); return false; }
  };
  const dietLabel = DIETS.find((d) => d[0] === p.diet) ?? DIETS[1];
  const all = [...p.allergens.map((a) => a.replace("_", " ")), ...(p.custom_allergens ?? [])];
  const home = p.home_address ?? p.address;
  const away = home.lat !== p.address.lat || home.lng !== p.address.lng || home.line !== p.address.line;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-orange-200 bg-brand-light px-4 py-1.5">
      <Popover label="Edit food preference" triggerClass={chip} trigger={<>{dietLabel[1]} {dietLabel[0] === "anything" ? "Eats anything" : dietLabel[2]} <Caret /></>}>
        {(close) => (
          <div role="radiogroup" className="space-y-1">
            <p className="px-1 text-xs font-semibold text-stone-500">Food preference</p>
            {DIETS.map(([id, icon, label]) => (
              <button key={id} type="button" role="radio" aria-checked={p.diet === id} onClick={async () => { if (await save({ diet: id })) close(); }}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-brand-light ${p.diet === id ? "bg-brand-light font-semibold" : ""}`}>
                <span className="text-lg">{icon}</span>{label}{p.diet === id && <span className="ml-auto text-brand">✓</span>}
              </button>
            ))}
            {err && <p className="text-xs text-red-600">{err}</p>}
          </div>
        )}
      </Popover>

      <Popover label="Edit allergens" panelClass="w-[28rem]" triggerClass={chip}
        trigger={<>⚠️ {all.length ? (all.length > 2 ? `${all.slice(0, 2).join(", ")} +${all.length - 2}` : all.join(", ")) : "No Allergens"} <Caret /></>}>
        {(close) => <AllergenEditor p={p} save={save} err={err} close={close} />}
      </Popover>

      <Popover label="Edit budget" triggerClass={chip} trigger={<>₹{p.default_budget} <Caret /></>}>
        {(close) => <BudgetEditor p={p} save={save} err={err} close={close} />}
      </Popover>

      <Popover label="Delivery location" panelClass="w-80" triggerClass={`${chip} ${p.recipient || away || p.exploring ? "!bg-orange-100 ring-1 ring-brand" : ""}`}
        trigger={<>{p.exploring ? "🧭 Exploring · " : p.recipient ? "🎁 For " + p.recipient.name.split(" ")[0] + " · " : <PinIcon className="h-3.5 w-3.5 text-brand" />}{p.address.city} <Caret /></>}>
        {(close) => (
          <div className="space-y-2 text-sm">
            {p.exploring && <p className="rounded-lg bg-amber-100 p-2 text-xs text-amber-900">🧭 You're just exploring {p.address.city}. Ordering is paused until you switch back to your address or set a delivery address.</p>}
            {p.recipient && (
              <div className="rounded-lg bg-orange-50 p-2"><p className="text-xs font-semibold text-stone-500">Ordering for</p>
                <p className="font-semibold">{p.recipient.name}</p><p className="text-stone-600">{p.recipient.phone}</p></div>
            )}
            <div><p className="text-xs font-semibold text-stone-500">{p.recipient ? "Deliver to" : away ? "Browsing" : "Your address"}</p>
              <p>{p.address.line}</p></div>
            {away && <div className="border-t pt-2"><p className="text-xs font-semibold text-stone-500">Your home address</p><p className="text-stone-600">{home.line}</p>
              <button type="button" className="mt-1 text-brand underline" onClick={async () => { if (await save({ address: home, address_for: "me" })) close(); }}>Switch back to my address</button></div>}
            <button type="button" className={btn + " w-full"} onClick={() => { close(); setDialog(true); }}>Change location</button>
            {err && <p className="text-xs text-red-600">{err}</p>}
          </div>
        )}
      </Popover>
      {dialog && <LocationDialog p={p} save={save} close={() => setDialog(false)} />}
    </div>
  );
}

const Caret = () => <svg viewBox="0 0 20 20" className="h-3 w-3 text-stone-400" fill="currentColor"><path d="M5 7l5 6 5-6z" /></svg>;

function AllergenEditor({ p, save, err, close }: { p: Profile; save: Save; err: string; close: () => void }) {
  const [a, setA] = useState(p.allergens); const [c, setC] = useState(p.custom_allergens ?? []); const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-3">
      <p className="px-1 text-xs font-semibold text-stone-500">Allergens Genie must avoid</p>
      <AllergenPicker allergens={a} custom={c} onChange={(x, y) => { setA(x); setC(y); }} />
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex justify-end gap-2"><button type="button" onClick={close} className="px-3 text-sm text-stone-600">Cancel</button>
        <button type="button" disabled={busy} className={btn} onClick={async () => { setBusy(true); if (await save({ allergens: a, custom_allergens: c })) close(); else setBusy(false); }}>Save</button></div>
    </div>
  );
}

function BudgetEditor({ p, save, err, close }: { p: Profile; save: Save; err: string; close: () => void }) {
  const [text, setText] = useState(String(p.default_budget)); const n = Number(text); const ok = Number.isInteger(n) && n >= 50 && n <= 20000;
  return (
    <div className="space-y-2">
      <p className="px-1 text-xs font-semibold text-stone-500">Default budget</p>
      <div className="flex flex-wrap gap-1.5">
        {BUDGETS.map((b) => <button key={b} type="button" onClick={() => setText(String(b))} aria-pressed={n === b}
          className={`rounded-full border px-3 py-1 text-sm ${n === b ? "border-brand bg-brand text-white" : "border-stone-300 hover:border-brand"}`}>₹{b}</button>)}
      </div>
      <div className="flex items-center rounded-lg border border-stone-300 focus-within:border-brand"><span className="border-r px-3 py-1.5 text-stone-600">₹</span>
        <input className="w-full rounded-r-lg px-3 py-1.5 text-sm focus:outline-none" inputMode="numeric" value={text} aria-label="Custom budget" onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 5))} /></div>
      {!ok && <p className="text-xs text-red-600">Enter ₹50 to ₹20,000.</p>}
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex justify-end gap-2"><button type="button" onClick={close} className="px-3 text-sm text-stone-600">Cancel</button>
        <button type="button" disabled={!ok} className={btn} onClick={async () => { if (await save({ default_budget: n })) close(); }}>Save</button></div>
    </div>
  );
}

type Mode = "other" | "explore" | "me";
function LocationDialog({ p, save, close }: { p: Profile; save: Save; close: () => void }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [addr, setAddr] = useState<AddressValue>({ place: null, details: "" });
  const [name, setName] = useState(""); const [phone, setPhone] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const opts: [Mode, string, string, string][] = [
    ["other", "🎁", "Yes, ordering for someone else", "We'll deliver to them and add their name and number"],
    ["explore", "🧭", "Just exploring food in another city", "Browse restaurants there. Ordering is paused until you switch back"],
    ["me", "🏠", "No, I've moved to a new address", "Use it as my own address from now on"],
  ];
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    if (!mode) return;
    if (mode === "other") {
      if (!name.trim()) return setErr("Enter the person's name.");
      if (!/^[6-9]\d{9}$/.test(phone)) return setErr("Enter a valid 10-digit mobile number (starts with 6-9).");
    }
    const bad = addressError(addr, mode === "explore" ? "place" : "both");
    if (bad) return setErr(bad);
    const place = addr.place!;
    const address = { line: mode === "explore" || !addr.details.trim() ? place.label : `${addr.details.trim()}, ${place.label}`, city: servedCity(place.lat, place.lng) ?? place.city, lat: place.lat, lng: place.lng };
    setBusy(true);
    const ok = await save({ address, address_for: mode, ...(mode === "other" ? { recipient: { name: name.trim(), phone: "+91" + phone } } : {}) });
    if (ok) close(); else { setBusy(false); setErr("Couldn't save. Please try again."); }
  };
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Change delivery location" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <form onSubmit={submit} className="max-h-[92dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between"><h2 className="text-lg font-extrabold">Are you ordering for someone else?</h2>
          <button type="button" onClick={close} aria-label="Close" className="rounded-full px-2 text-xl text-stone-500 hover:bg-stone-100">×</button></div>
        <div role="radiogroup" className="space-y-2">
          {opts.map(([id, icon, label, sub]) => (
            <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => { setMode(id); setErr(""); }}
              className={`flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left ${mode === id ? "border-brand bg-brand-light" : "border-stone-200 hover:border-brand/50"}`}>
              <span className="text-2xl">{icon}</span><span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-stone-500">{sub}</span></span>
            </button>
          ))}
        </div>
        {mode === "other" && (
          <div className="space-y-2 rounded-xl bg-orange-50 p-3">
            <p className="text-sm font-medium">Who is it for?</p>
            <input className={field} placeholder="Their name" autoComplete="off" value={name} onChange={(e) => setName(titleCase(e.target.value))} />
            <div className="flex items-center rounded-lg border border-stone-300 bg-white focus-within:border-brand"><span className="select-none border-r px-3 py-2 text-sm text-stone-600">+91</span>
              <input className="w-full rounded-r-lg px-3 py-2 text-sm focus:outline-none" placeholder="Their 10-digit mobile number" type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(tenDigits(e.target.value))} /></div>
          </div>
        )}
        {mode && (
          <div><p className="mb-1 text-sm font-medium">{mode === "other" ? "Their delivery address" : mode === "explore" ? "Which area or city?" : "Your new address"}</p>
            <AddressPicker part={mode === "explore" ? "place" : "both"} value={addr} onChange={setAddr} /></div>
        )}
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end gap-2 pt-1"><button type="button" onClick={close} className="px-4 text-sm text-stone-600">Cancel</button>
          <button disabled={!mode || busy} className={btn}>{busy ? "Saving…" : mode === "explore" ? "Start exploring" : "Save location"}</button></div>
        <p className="text-xs text-stone-400">Currently: {p.address.line}</p>
      </form>
    </div>
  );
}
