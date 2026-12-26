import { FormEvent, useState } from "react";
import { api } from "../lib/api";
import { ButtonSpinner } from "../components/Loader";
import { tenDigits, titleCase } from "../lib/format";
import logoUrl from "../assets/twiggy-logo.svg";

const box = "w-full rounded-lg border border-stone-300 px-3 py-2 focus:border-brand focus:outline-none";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function PasswordInput({ value, onChange, placeholder, minLength, autoComplete }: { value: string; onChange: (v: string) => void; placeholder: string; minLength?: number; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input className={box + " pr-11"} placeholder={placeholder} type={show ? "text" : "password"} minLength={minLength} autoComplete={autoComplete}
        value={value} onChange={(e) => onChange(e.target.value)} required />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-stone-500 hover:text-brand">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
          {show && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </div>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-lg">
        <h1 className="mb-1"><img src={logoUrl} alt="Twiggy" className="h-14" /><span className="sr-only">Twiggy Genie</span></h1>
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
    e.preventDefault(); setErr("");
    if (!EMAIL_RE.test(email)) return setErr("Enter a valid email address, e.g. name@example.com");
    setBusy(true);
    try { onToken((await api<{ token: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) })).token); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Log in to order with Genie">
      <form onSubmit={submit} className="space-y-3">
        <input className={box} placeholder="Email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <PasswordInput placeholder="Password" autoComplete="current-password" value={password} onChange={setPassword} />
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-brand py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{busy ? <ButtonSpinner /> : "Log in"}</button>
      </form>
      <p className="mt-3 text-center text-sm">New here? <button className="text-brand underline" onClick={goSignup}>Create an account</button></p>
    </Shell>
  );
}

export function Signup({ onToken, goLogin }: { onToken: (t: string) => void; goLogin: () => void }) {
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    if (!f.name.trim()) return setErr("Enter your name");
    if (!/^[6-9]\d{9}$/.test(f.phone)) return setErr("Enter a valid 10-digit mobile number (starts with 6-9)");
    if (!EMAIL_RE.test(f.email)) return setErr("Enter a valid email address, e.g. name@example.com");
    setBusy(true);
    try { onToken((await api<{ token: string }>("/api/auth/signup", { method: "POST", body: JSON.stringify({ ...f, name: f.name.trim(), phone: "+91" + f.phone }) })).token); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Create your account">
      <form onSubmit={submit} className="space-y-3">
        <input className={box} placeholder="Name" autoComplete="name" value={f.name} onChange={(e) => set("name", titleCase(e.target.value))} required />
        <div className="flex items-center rounded-lg border border-stone-300 focus-within:border-brand">
          <span className="select-none border-r border-stone-300 px-3 py-2 text-stone-600">+91</span>
          <input className="w-full rounded-r-lg px-3 py-2 focus:outline-none" placeholder="10-digit mobile number" type="tel" inputMode="numeric" autoComplete="tel-national"
            maxLength={14} value={f.phone} onChange={(e) => set("phone", tenDigits(e.target.value))} required />
        </div>
        <input className={box} placeholder="Email" type="email" inputMode="email" autoComplete="email" value={f.email} onChange={(e) => set("email", e.target.value)} required />
        <PasswordInput placeholder="Password (min 6)" autoComplete="new-password" minLength={6} value={f.password} onChange={(v) => set("password", v)} />
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-brand py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{busy ? <ButtonSpinner /> : "Sign up"}</button>
      </form>
      <p className="mt-3 text-center text-sm">Have an account? <button className="text-brand underline" onClick={goLogin}>Log in</button></p>
    </Shell>
  );
}
