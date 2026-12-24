import { FormEvent, useState } from "react";
import { api } from "../api";
import type { Profile } from "../types";

const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"];
const CITIES: Record<string, [number, number]> = {
  Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777], Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867], Pune: [18.5204, 73.8567], Chennai: [13.0827, 80.2707],
};

export default function ProfilePage({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const [name, setName] = useState(profile.name);
  const [city, setCity] = useState(profile.address.city);
  const [line, setLine] = useState(profile.address.line);
  const [diet, setDiet] = useState(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [budget, setBudget] = useState(profile.default_budget);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const toggle = (a: string) => setAllergens(allergens.includes(a) ? allergens.filter((x) => x !== a) : [...allergens, a]);
  const box = "w-full rounded-lg border border-stone-300 px-3 py-2";

  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const same = city === profile.address.city;
    const [lat, lng] = same ? [profile.address.lat, profile.address.lng] : CITIES[city];
    try {
      onSaved(await api<Profile>("/api/profile", { method: "PUT", body: JSON.stringify({ name, diet, allergens, default_budget: budget, address: { line, city, lat, lng } }) }));
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} className="mx-auto max-w-lg space-y-4 overflow-y-auto p-4">
      <h2 className="text-xl font-bold">Your profile</h2>
      <p className="text-sm text-stone-500">Diet and allergens here are enforced by Twiggy's servers on every order, whichever assistant you use.</p>
      <label className="block text-sm font-medium">Name<input className={box} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block text-sm font-medium">Delivery address<input className={box} value={line} onChange={(e) => setLine(e.target.value)} /></label>
      <label className="block text-sm font-medium">City
        <select className={box} value={city} onChange={(e) => setCity(e.target.value)}>{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block text-sm font-medium">Diet
        <select className={box} value={diet} onChange={(e) => setDiet(e.target.value)}>{["veg", "jain", "eggetarian", "nonveg"].map((d) => <option key={d}>{d}</option>)}</select></label>
      <fieldset><legend className="text-sm font-medium">Allergens</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {ALLERGENS.map((a) => (
            <button type="button" key={a} onClick={() => toggle(a)} aria-pressed={allergens.includes(a)}
              className={`rounded-full border px-3 py-1 text-sm ${allergens.includes(a) ? "border-brand bg-brand text-white" : "border-stone-300 bg-white"}`}>{a}</button>
          ))}
        </div></fieldset>
      <label className="block text-sm font-medium">Default budget (₹)<input className={box} type="number" min={1} value={budget} onChange={(e) => setBudget(Number(e.target.value))} /></label>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button disabled={busy} className="rounded-lg bg-brand px-5 py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
    </form>
  );
}
