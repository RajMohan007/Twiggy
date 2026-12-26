import Onboarding from "./pages/Onboarding";
import { useCallback, useEffect, useState } from "react";
import { getProfile, getToken, setToken } from "./lib/api";
import Chat from "./pages/Chat";
import { Login, Signup } from "./pages/Auth";
import ProfileBar from "./components/ProfileBar";
import { PageLoader } from "./components/Loader";
import Popover from "./components/Popover";
import Orders from "./pages/Orders";
import ProfilePage from "./pages/Profile";
import type { Profile } from "./types";
import iconUrl from "./assets/twiggy-icon.svg";

type Page = "login" | "signup" | "chat" | "profile" | "orders";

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
        <button className="flex items-center gap-2 text-xl font-extrabold tracking-tight" onClick={() => setPage("chat")}>
          <img src={iconUrl} alt="" className="h-8 w-8 rounded-full bg-white p-1" />Twiggy <span className="font-light">Genie</span>
        </button>
        <nav className="flex items-center gap-3 text-sm">
          {profile && (
            <Popover label="Account menu" align="right" panelClass="w-56"
              triggerClass="flex h-9 w-9 items-center justify-center rounded-full bg-white font-extrabold text-brand shadow ring-2 ring-white/40 hover:ring-white"
              trigger={<svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><circle cx="12" cy="8" r="4.2" /><path d="M3.5 21c0-4.6 3.8-7.5 8.5-7.5s8.5 2.9 8.5 7.5z" /></svg>}>
              {(close) => (
                <div className="text-sm">
                  <div className="border-b pb-2"><p className="truncate font-semibold">{profile.name}</p><p className="truncate text-xs text-stone-500">{profile.email}</p></div>
                  <button className="mt-1 w-full rounded-lg px-2 py-1.5 text-left hover:bg-brand-light" onClick={() => { close(); setPage("chat"); }}>💬 Chat with Genie</button>
                  <button className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-brand-light" onClick={() => { close(); setPage("orders"); }}>🧾 My orders</button>
                  <button className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-brand-light" onClick={() => { close(); setPage("profile"); }}>👤 My profile</button>
                  <button className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-brand-light" onClick={() => { close(); logout(); }}>↩️ Log out</button>
                </div>
              )}
            </Popover>
          )}
        </nav>
      </header>
      {profile && profile.onboarded && <ProfileBar p={profile} onChange={setProfile} />}
      <main className="min-h-0 flex-1 overflow-y-auto">
        {!profile ? <PageLoader text="Loading your profile" /> : !profile.onboarded ? (
          <Onboarding profile={profile} onDone={(p) => { setProfile(p); setPage("chat"); }} />
        ) : (
          <>
            {/* Chat stays mounted (just hidden) so the conversation, cart and live order survive visiting other pages. */}
            <div className={page === "chat" ? "h-full" : "hidden"}><Chat profile={profile} /></div>
            {page === "profile" && <ProfilePage profile={profile} onSaved={(p) => setProfile(p)} />}
            {page === "orders" && <Orders onChat={() => setPage("chat")} />}
          </>
        )}
      </main>
    </div>
  );
}
