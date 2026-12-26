import { useState } from "react";
import { api } from "../lib/api";
import type { Profile } from "../types";
import { OverlayLoader } from "../components/Loader";
import AllergenPicker, { Tile } from "../components/AllergenPicker";
import AddressPicker, { addressError, servedCity, type AddressValue } from "../components/AddressPicker";

const DIETS = [
  { id: "anything", label: "Food is my only hobby", sub: "I eat everything on this list", icon: "🤤", wide: true },
  { id: "nonveg", label: "Non-veg", sub: "Chicken, fish, mutton & more", icon: "🍗" }, { id: "veg", label: "Vegetarian", sub: "No meat, no egg", icon: "🥗" },
  { id: "eggetarian", label: "Egg", sub: "Veg + eggs", icon: "🍳" }, { id: "jain", label: "Jain", sub: "No onion, garlic or roots", icon: "🥕" },
];
const BUDGETS = [
  { v: 200, label: "Light bite", icon: "🥪" }, { v: 500, label: "Regular", icon: "🍛" },
  { v: 1000, label: "Feast", icon: "🍱" }, { v: 2000, label: "Party", icon: "🎉" },
];

const MIN_BUDGET = 50, MAX_BUDGET = 20000;
const budgetOk = (n: number) => Number.isInteger(n) && n >= MIN_BUDGET && n <= MAX_BUDGET;

function CustomBudget({ budget, onChange }: { budget: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(BUDGETS.some((b) => b.v === budget) ? "" : String(budget || ""));
  const n = Number(text);
  const set = (t: string) => { const d = t.replace(/\D/g, "").slice(0, 5); setText(d); onChange(d ? Number(d) : 0); };
  const bad = text !== "" && !budgetOk(n);
  return (
    <div className="space-y-3 rounded-2xl border-2 border-dashed border-stone-300 bg-white/60 p-4">
      <p className="text-sm font-medium">Or set your own budget</p>
      <div className={`flex items-center rounded-lg border bg-white focus-within:border-brand ${bad ? "border-red-400" : "border-stone-300"}`}>
        <span className="select-none border-r border-stone-300 px-3 py-2 text-stone-600">₹</span>
        <input className="w-full rounded-r-lg px-3 py-2 focus:outline-none" inputMode="numeric" placeholder={`${MIN_BUDGET} to ${MAX_BUDGET.toLocaleString("en-IN")}`}
          value={Number(text) === budget ? text : ""} onChange={(e) => set(e.target.value)} aria-label="Custom budget in rupees" />
      </div>
      <input type="range" min={100} max={5000} step={50} value={Math.min(Math.max(budget, 100), 5000)} aria-label="Budget slider" className="w-full accent-orange-500"
        onChange={(e) => { setText(e.target.value); onChange(Number(e.target.value)); }} />
      <div className="flex justify-between text-xs text-stone-500"><span>₹100</span><span>₹5,000</span></div>
      {bad && <p className="text-sm text-red-600">Enter an amount between ₹{MIN_BUDGET} and ₹{MAX_BUDGET.toLocaleString("en-IN")}.</p>}
    </div>
  );
}

export default function Onboarding({ profile, onDone }: { profile: Profile; onDone: (p: Profile) => void }) {
  const [step, setStep] = useState(0);
  const [addr, setAddr] = useState<AddressValue>({ place: null, details: "" });
  const [gender, setGender] = useState<"male" | "female" | null>(profile.gender ?? null);
  const [diet, setDiet] = useState(profile.diet || "anything");
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [custom, setCustom] = useState<string[]>(profile.custom_allergens ?? []);
  const [budget, setBudget] = useState(profile.default_budget || 500);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const steps = ["How should we greet you?", "What are your food preferences?", "Any allergies?", "What's your usual budget?", "Where should we deliver?"];

  const finish = async () => {
    setBusy(true); setErr("");
    const place = addr.place!;
    const city = servedCity(place.lat, place.lng) ?? place.city;
    const started = Date.now();
    try {
      const saved = await api<Profile>("/api/profile", { method: "PUT", body: JSON.stringify({
        gender, diet, allergens, custom_allergens: custom, default_budget: budget, onboarded: true, address: { line: `${addr.details.trim()}, ${place.label}`, city, lat: place.lat, lng: place.lng } }) });
      await new Promise((r) => setTimeout(r, Math.max(0, 2800 - (Date.now() - started)))); // let the "curating" moment land
      onDone(saved);
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  };

  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col gap-5 p-5">
      {busy && <OverlayLoader title="Curating things just for you" messages={["Setting up your taste profile…", "Filtering out what you can't eat…", "Finding the best restaurants near you…", "Teaching Genie your favourites…", "Almost ready…"]} />}
      <div>
        <p className="text-sm text-stone-500">Hi {profile.name.split(" ")[0]}! Step {step + 1} of {steps.length}</p>
        <div className="mt-1 h-1.5 rounded-full bg-stone-200"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${((step + 1) / steps.length) * 100}%` }} /></div>
        <h2 className="mt-3 text-2xl font-extrabold">{steps[step]}</h2>
        {step === 4 && <p className="text-sm text-stone-500">Flat or house number, floor and a landmark help the rider find you.</p>}
        {step === 2 && <p className="text-sm text-stone-500">Genie will never put these in your cart or recommend them. Skip if none.</p>}
      </div>
      {step === 0 && (
        <div className="grid grid-cols-2 gap-3">
          <Tile on={gender === "male"} icon="👨" label="Male" onClick={() => setGender("male")} />
          <Tile on={gender === "female"} icon="👩" label="Female" onClick={() => setGender("female")} />
        </div>
      )}
      {step === 2 && <AllergenPicker allergens={allergens} custom={custom} onChange={(a, c) => { setAllergens(a); setCustom(c); }} />}
      {step === 3 && <CustomBudget budget={budget} onChange={setBudget} />}
      {step === 4 && <AddressPicker value={addr} onChange={setAddr} />}
      <div className={`grid gap-3 ${"grid-cols-2 sm:grid-cols-3"}`}>
        {step === 1 && DIETS.map((d) => <Tile key={d.id} on={diet === d.id} icon={d.icon} label={d.label} sub={d.sub} wide={d.wide} onClick={() => setDiet(d.id)} />)}
        {step === 3 && BUDGETS.map((b) => <Tile key={b.v} on={budget === b.v} icon={b.icon} label={`${b.label} · ₹${b.v}`} onClick={() => setBudget(b.v)} />)}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="mt-auto flex justify-between">
        <button disabled={step === 0} onClick={() => setStep(step - 1)} className="rounded-lg px-4 py-2 text-stone-600 disabled:invisible">Back</button>
        {step < steps.length - 1
          ? <button disabled={(step === 0 && !gender) || (step === 3 && !budgetOk(budget))} onClick={() => setStep(step + 1)} className="rounded-lg bg-brand px-6 py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">{step === 2 && !allergens.length && !custom.length ? "No allergies" : "Next"}</button>
          : <button disabled={busy || !!addressError(addr)} onClick={finish} className="rounded-lg bg-brand px-6 py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Start ordering</button>}
      </div>
    </div>
  );
}
