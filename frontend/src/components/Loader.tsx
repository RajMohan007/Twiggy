import { useEffect, useState } from "react";
import iconUrl from "../assets/twiggy-icon.svg";

/** Brand loader: Twiggy pin that gently pulses inside a spinning ring. One component for every loading state. */
export function Spinner({ size = 56, label = "Loading" }: { size?: number; label?: string }) {
  return (
    <span role="status" aria-label={label} className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <span className="absolute inset-0 rounded-full border-[3px] border-brand/20" />
      <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-transparent border-t-brand" style={{ animationDuration: "0.9s" }} />
      <img src={iconUrl} alt="" className="animate-pulse" style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  );
}

/** Tiny inline spinner for buttons. */
export function ButtonSpinner() {
  return <span role="status" aria-label="Loading" className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white align-[-2px]" />;
}

/** Fills the page area while a screen's data is loading. */
export function PageLoader({ text = "Loading" }: { text?: string }) {
  return (
    <div className="flex h-full min-h-[50vh] flex-col items-center justify-center gap-4 p-6 text-stone-500" aria-busy="true">
      <Spinner size={64} label={text} />
      <p className="text-sm font-medium">{text}…</p>
    </div>
  );
}

/** Full-screen modal with a progress bar and rotating messages, for longer waits. */
export function OverlayLoader({ title, messages, duration = 2800 }: { title: string; messages: string[]; duration?: number }) {
  const [i, setI] = useState(0);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, messages.length - 1)), duration / messages.length);
    const f = requestAnimationFrame(() => setFull(true)); // start the fill after first paint so the transition runs
    return () => { clearInterval(t); cancelAnimationFrame(f); };
  }, [messages.length, duration]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-live="polite" aria-label={title}>
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 text-center shadow-2xl">
        <div className="flex justify-center"><Spinner size={88} label={title} /></div>
        <h2 className="mt-5 text-lg font-extrabold">{title}</h2>
        <p key={i} className="mt-1 h-5 animate-pulse text-sm text-stone-500">{messages[i]}</p>
        <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-stone-200" role="progressbar" aria-label={title}>
          <div className="h-full rounded-full bg-brand transition-[width] ease-out" style={{ width: full ? "100%" : "0%", transitionDuration: `${duration - 200}ms` }} />
        </div>
      </div>
    </div>
  );
}
