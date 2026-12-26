import { FormEvent, useState } from "react";
import { api } from "../lib/api";
import type { Profile } from "../types";
import { PinIcon } from "../components/AddressPicker";
import { ButtonSpinner } from "../components/Loader";
import AllergenPicker from "../components/AllergenPicker";
import AddressPicker, { addressError, servedCity, splitLine, type AddressValue } from "../components/AddressPicker";

function ProfileForm({ profile, onSaved, onCancel }: { profile: Profile; onSaved: (p: Profile) => void; onCancel: () => void }) {
  const [name, setName] = useState(profile.name);
  const [gender, setGender] = useState(profile.gender ?? null);
  const [addr, setAddr] = useState<AddressValue>(() => splitLine(profile.address.line, profile.address.lat, profile.address.lng, profile.address.city));
  const [diet, setDiet] = useState(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [custom, setCustom] = useState<string[]>(profile.custom_allergens ?? []);
  const [budget, setBudget] = useState(profile.default_budget);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const box = "w-full rounded-lg border border-stone-300 px-3 py-2";

  const save = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    const bad = addressError(addr);
    if (bad) return setErr(bad);
    setBusy(true);
    const place = addr.place!;
    try {
      onSaved(await api<Profile>("/api/profile", { method: "PUT", body: JSON.stringify({ name, gender, diet, allergens, custom_allergens: custom, default_budget: budget, address: { line: `${addr.details.trim()}, ${place.label}`, city: servedCity(place.lat, place.lng) ?? place.city, lat: place.lat, lng: place.lng } }) }));
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} className="mx-auto max-w-lg space-y-6 p-4 pb-8">
      <header className="space-y-1">
        <h2 className="text-xl font-bold">Edit your profile</h2>
        <p className="text-sm text-stone-500">Diet and allergens here are enforced by Twiggy's servers on every order, whichever assistant you use.</p>
      </header>
      <Section title="Name">
        <input aria-label="Name" className={box} value={name} onChange={(e) => setName(e.target.value)} />
      </Section>
      <Section title="Gender">
        <div className="flex gap-2" role="radiogroup" aria-label="Gender">
          {([["male", "👨", "Male"], ["female", "👩", "Female"]] as const).map(([v, i, l]) => (
            <button key={v} type="button" role="radio" aria-checked={gender === v} onClick={() => setGender(v)}
              className={`flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm ${gender === v ? "border-brand bg-brand text-white" : "border-stone-300 bg-white hover:border-brand"}`}><span>{i}</span>{l}</button>
          ))}
        </div>
      </Section>
      <Section title="Delivery address">
        <AddressPicker value={addr} onChange={setAddr} />
      </Section>
      <Section title="Food preference">
        <select aria-label="Food preference" className={box} value={diet} onChange={(e) => setDiet(e.target.value)}>{[["anything", "Food is my only hobby (I eat everything)"], ["nonveg", "Non-veg"], ["veg", "Vegetarian"], ["eggetarian", "Egg"], ["jain", "Jain"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </Section>
      <Section title="Allergens">
        <AllergenPicker allergens={allergens} custom={custom} onChange={(a, c) => { setAllergens(a); setCustom(c); }} />
      </Section>
      <Section title="Default budget (₹)">
        <input aria-label="Default budget in rupees" className={box} type="number" min={1} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
      </Section>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex items-center gap-3">
        <button disabled={busy} className="rounded-lg bg-brand px-5 py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{busy ? <ButtonSpinner /> : "Save"}</button>
        <button type="button" onClick={onCancel} className="px-3 py-2 text-stone-600 hover:underline">Cancel</button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-2"><h3 className="text-sm font-semibold text-stone-700">{title}</h3>{children}</section>;
}

const DIET_LABEL: Record<string, [string, string]> = {
  anything: ["🤤", "Food is my only hobby (I eat everything)"], nonveg: ["🍗", "Non-veg"], veg: ["🥗", "Vegetarian"], eggetarian: ["🍳", "Egg"], jain: ["🥕", "Jain"],
};
const ALLERGEN_LABEL: Record<string, string> = { dairy: "Dairy", gluten: "Gluten", soy: "Soy", peanut: "Peanut", tree_nut: "Tree nuts", egg: "Egg", shellfish: "Shellfish" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const ic = "h-4 w-4 shrink-0 text-brand";
const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const PhoneIcon = () => <svg {...svg} className={ic}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" /></svg>;
const MailIcon = () => <svg {...svg} className={ic}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>;
const RupeeIcon = () => <svg {...svg} className="h-5 w-5 shrink-0 text-brand"><circle cx="12" cy="12" r="9.5" /><path d="M8.5 7.5h7M8.5 11h7M8.5 7.5h1.5a3 3 0 0 1 0 6H8.5l6 4" /></svg>;
const fmtPhone = (p: string) => (/^\+91\d{10}$/.test(p) ? `+91 ${p.slice(3, 8)} ${p.slice(8)}` : p);

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-xl bg-white p-4 shadow-sm"><h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">{title}</h3><div className="mt-1 text-stone-800">{children}</div></section>;
}

export default function ProfilePage({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <ProfileForm profile={profile} onCancel={() => setEditing(false)} onSaved={(p) => { onSaved(p); setEditing(false); }} />;
  const diet = DIET_LABEL[profile.diet] ?? ["🍽️", profile.diet];
  const al = [...profile.allergens.map((a) => ALLERGEN_LABEL[a] ?? cap(a)), ...(profile.custom_allergens ?? []).map(cap)];
  return (
    <div className="mx-auto max-w-lg space-y-4 p-4 pb-8">
      <header className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-xl font-bold">Your profile</h2>
          <p className="text-sm text-stone-500">Diet and allergens here are enforced by Twiggy's servers on every order, whichever assistant you use.</p>
        </div>
        <button type="button" onClick={() => setEditing(true)} aria-label="Edit profile" title="Edit profile"
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-brand px-3 py-1.5 text-sm font-semibold text-brand-dark hover:bg-brand-light">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>Edit
        </button>
      </header>
      <Row title="Name"><p className="font-medium">{profile.gender && <span className="mr-1.5" title={profile.gender === "male" ? "Male" : "Female"}>{profile.gender === "male" ? "👨" : "👩"}</span>}{profile.name}</p>
        <div className="mt-1 space-y-0.5 text-sm text-stone-600">
          {profile.phone && <p className="flex items-center gap-2"><PhoneIcon />{fmtPhone(profile.phone)}</p>}
          <p className="flex items-center gap-2"><MailIcon />{profile.email}</p>
        </div></Row>
      <Row title="Delivery address"><p className="flex items-start gap-2"><PinIcon className="mt-1 h-4 w-4 shrink-0 text-brand" /><span>{profile.address.line}</span></p>
        {profile.recipient && <p className="mt-1 text-sm text-stone-500">🎁 For {profile.recipient.name} · {profile.recipient.phone}</p>}</Row>
      <Row title="Food preference"><p><span className="mr-1.5">{diet[0]}</span>{diet[1]}</p></Row>
      <Row title="Allergens">
        {al.length ? <div className="mt-1 flex flex-wrap gap-2">{al.map((a) => <span key={a} className="rounded-full border border-brand bg-brand-light px-3 py-0.5 text-sm">{a}</span>)}</div> : <p className="flex items-center gap-2"><span className="text-xl">🎉</span><span><span className="font-semibold">Nothing to dodge, lucky you!</span> <span className="text-sm text-stone-500">Genie can dish up anything on the menu.</span></span></p>}
      </Row>
      <Row title="Default budget"><p className="flex items-center gap-2"><RupeeIcon /><span className="font-medium">₹{profile.default_budget}</span><span className="text-sm text-stone-500">per order</span></p></Row>
    </div>
  );
}
