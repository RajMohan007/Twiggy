import { useCallback, useEffect, useState } from "react";
import { getProfile, getToken, setToken } from "./api";
import Chat from "./pages/Chat";
import { Login, Signup } from "./pages/Auth";
import ProfilePage from "./pages/Profile";
import type { Profile } from "./types";

type Page = "login" | "signup" | "chat" | "profile";

export default function App() {
  const [page, setPage] = useState<Page>(getToken() ? "chat" : "login");
  const [profile, setProfile] = useState<Profile | null>(null);

  const refresh = useCallback(async () => {
    try { setProfile(await getProfile()); } catch { setToken(null); setProfile(null); setPage("login"); }
  }, []);
  useEffect(() => { if (getToken()) void refresh(); }, [refresh]);

  const authed = (t: string) => { setToken(t); void refresh(); setPage("chat"); };
  const logout = () => { setToken(null); setProfile(null); setPage("login"); };

  if (page === "login") return <Login onToken={authed} goSignup={() => setPage("signup")} />;
  if (page === "signup") return <Signup onToken={authed} goLogin={() => setPage("login")} />;
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between bg-brand px-4 py-2 text-white shadow">
        <button className="text-xl font-extrabold tracking-tight" onClick={() => setPage("chat")}>🍴 Twiggy <span className="font-light">Genie</span></button>
        <nav className="flex gap-3 text-sm">
          <button className="hover:underline" onClick={() => setPage("chat")}>Chat</button>
          <button className="hover:underline" onClick={() => setPage("profile")}>Profile</button>
          <button className="hover:underline" onClick={logout}>Log out</button>
        </nav>
      </header>
      {profile && <ProfileChips p={profile} />}
      <main className="min-h-0 flex-1">
        {page === "profile" && profile ? <ProfilePage profile={profile} onSaved={(p) => { setProfile(p); setPage("chat"); }} /> : profile ? <Chat profile={profile} /> : <p className="p-6">Loading…</p>}
      </main>
    </div>
  );
}

function ProfileChips({ p }: { p: Profile }) {
  const chip = "rounded-full bg-white px-2.5 py-0.5 text-xs font-medium shadow-sm";
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-orange-200 bg-brand-light px-4 py-1.5">
      <span className={chip}>🥗 {p.diet}</span>
      <span className={chip}>⚠️ {p.allergens.length ? p.allergens.join(", ") : "no allergens"}</span>
      <span className={chip}>₹{p.default_budget} budget</span>
      <span className={chip}>📍 {p.address.city}</span>
    </div>
  );
}
