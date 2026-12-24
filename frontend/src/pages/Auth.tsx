import { FormEvent, useState } from "react";
import { api } from "../api";

const CITIES: Record<string, [number, number]> = {
  Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777], Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867], Pune: [18.5204, 73.8567], Chennai: [13.0827, 80.2707],
};
const box = "w-full rounded-lg border border-stone-300 px-3 py-2 focus:border-brand focus:outline-none";

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-lg">
        <h1 className="mb-1 text-2xl font-extrabold text-brand">🍴 Twiggy Genie</h1>
        <p className="mb-4 text-sm text-stone-500">{title}</p>
        {children}
      </div>
    </div>
  );
}

export function Login({ onToken, goSignup }: { onToken: (t: string) => void; goSignup: () => void }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { onToken((await api<{ token: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) })).token); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Log in to order with Genie">
      <form onSubmit={submit} className="space-y-3">
        <input className={box} placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className={box} placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-brand py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{busy ? "…" : "Log in"}</button>
      </form>
      <p className="mt-3 text-center text-sm">New here? <button className="text-brand underline" onClick={goSignup}>Create an account</button></p>
    </Shell>
  );
}

export function Signup({ onToken, goLogin }: { onToken: (t: string) => void; goLogin: () => void }) {
  const [f, setF] = useState({ name: "", email: "", password: "", city: "Bengaluru", diet: "nonveg", allergens: "", budget: 500 });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: string, v: string | number) => setF({ ...f, [k]: v });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const [lat, lng] = CITIES[f.city];
    try {
      const r = await api<{ token: string }>("/api/auth/signup", { method: "POST", body: JSON.stringify({
        name: f.name, email: f.email, password: f.password, diet: f.diet, default_budget: f.budget,
        allergens: f.allergens.split(",").map((s) => s.trim()).filter(Boolean), address: { line: `Home, ${f.city}`, city: f.city, lat, lng } }) });
      onToken(r.token);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Create your account">
      <form onSubmit={submit} className="space-y-3">
        <input className={box} placeholder="Name" value={f.name} onChange={(e) => set("name", e.target.value)} required />
        <input className={box} placeholder="Email" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} required />
        <input className={box} placeholder="Password (min 6)" type="password" minLength={6} value={f.password} onChange={(e) => set("password", e.target.value)} required />
        <select className={box} value={f.city} onChange={(e) => set("city", e.target.value)}>{Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}</select>
        <select className={box} value={f.diet} onChange={(e) => set("diet", e.target.value)}>
          {["veg", "jain", "eggetarian", "nonveg"].map((d) => <option key={d}>{d}</option>)}
        </select>
        <input className={box} placeholder="Allergens, comma separated (peanut, dairy…)" value={f.allergens} onChange={(e) => set("allergens", e.target.value)} />
        <input className={box} type="number" min={1} value={f.budget} onChange={(e) => set("budget", Number(e.target.value))} />
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-brand py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{busy ? "…" : "Sign up"}</button>
      </form>
      <p className="mt-3 text-center text-sm">Have an account? <button className="text-brand underline" onClick={goLogin}>Log in</button></p>
    </Shell>
  );
}
