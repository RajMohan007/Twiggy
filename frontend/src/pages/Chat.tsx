import { FormEvent, useEffect, useRef, useState } from "react";
import { api, streamSse } from "../lib/api";
import CartPanel from "../components/CartPanel";
import ChatPane from "../components/ChatPane";
import type { Cart, ChatMsg, Order, Profile, ToolStep } from "../types";
import { sttSupported, ttsSupported, useListen, useSpeak } from "../hooks/useVoice";

export default function Chat({ profile }: { profile: Profile }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const TERMINAL = ["DELIVERED", "CANCELLED"];
  const refreshCart = () => api<Cart>("/api/cart").then(setCart).catch(() => undefined);
  // Show the real cart and any order still on its way as soon as the page opens (not only after the first chat turn).
  useEffect(() => {
    void refreshCart();
    api<{ orders: Order[] }>("/api/orders").then((r) => setOrder(r.orders.find((o) => !TERMINAL.includes(o.status)) ?? null)).catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const conv = useRef<string | null>(null);
  const [readAloud, setReadAloud] = useState(() => ttsSupported && localStorage.getItem("genie.readAloud") === "1");
  const { listening, error: micError, start: startMic, stop: stopMic, clearError } = useListen(setInput);
  const { speaking, speak, cancel: stopSpeaking } = useSpeak();
  const wasBusy = useRef(false);

  // Speak the finished reply (once, after streaming ends). The text stays on screen.
  useEffect(() => {
    if (wasBusy.current && !busy && readAloud) {
      const last = msgs[msgs.length - 1];
      if (last?.role === "assistant" && last.text && !last.error) speak(last.text);
    }
    wasBusy.current = busy;
  }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleReadAloud = () => {
    const next = !readAloud;
    setReadAloud(next);
    localStorage.setItem("genie.readAloud", next ? "1" : "0");
    if (!next) stopSpeaking();
  };

  const patchLast = (f: (m: ChatMsg) => ChatMsg) => setMsgs((ms) => ms.map((m, i) => (i === ms.length - 1 ? f(m) : m)));

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    stopMic(); stopSpeaking();
    setBusy(true); setInput("");
    setMsgs((ms) => [...ms, { role: "user", text, tools: [] }, { role: "assistant", text: "", tools: [], streaming: true }]);
    // Text before a tool call is "thinking out loud": show only the text of the final step in the bubble.
    let stepText = "";
    try {
      for await (const { event, data } of streamSse("/api/genie/chat", { message: text, conversation_id: conv.current })) {
        if (event === "conversation") conv.current = data.conversation_id;
        else if (event === "token") { stepText += data.text; const t = stepText; patchLast((m) => ({ ...m, text: t })); }
        else if (event === "tool_call") { stepText = ""; patchLast((m) => ({ ...m, text: "", tools: [...m.tools, { id: data.id, name: data.name, args: data.args } as ToolStep] })); }
        else if (event === "tool_result") patchLast((m) => ({ ...m, tools: m.tools.map((t) => (t.id === data.id ? { ...t, ok: data.ok, error_code: data.error_code, summary: data.summary } : t)) }));
        else if (event === "cart_update") setCart(data.cart);
        else if (event === "preview") { patchLast((m) => ({ ...m, preview: data.preview })); setCart(data.preview); }
        else if (event === "order_update") { patchLast((m) => ({ ...m, order: m.order ?? data.order })); setOrder((o) => (o && o.id !== data.order.id && !TERMINAL.includes(o.status) && TERMINAL.includes(data.order.status) ? o : data.order)); }
        else if (event === "error") patchLast((m) => ({ ...m, error: data.message }));
        else if (event === "done") patchLast((m) => ({ ...m, streaming: false }));
      }
    } catch (e) {
      patchLast((m) => ({ ...m, error: `Connection problem: ${(e as Error).message}` }));
    } finally {
      patchLast((m) => ({ ...m, streaming: false }));
      setBusy(false);
      void refreshCart();
    }
  };

  const submit = (e: FormEvent) => { e.preventDefault(); void send(input); };
  const n = cart?.items.reduce((a, i) => a + i.quantity, 0) ?? 0;

  return (
    <div className="grid h-full grid-cols-1 md:grid-cols-[1fr_320px]">
      <section className="flex min-h-0 flex-col">
        <div className="min-h-0 flex-1 overflow-hidden"><div className="h-full overflow-y-auto"><ChatPane msgs={msgs} busy={busy} onSend={(t) => void send(t)} /></div></div>
        {micError && (
          <p className="flex items-center justify-between bg-red-50 px-4 py-1 text-xs text-red-700">
            <span>🎤 {micError}</span><button type="button" onClick={clearError} aria-label="Dismiss">✕</button>
          </p>
        )}
        <form onSubmit={submit} className="flex gap-2 border-t bg-white p-3">
          <input className="min-w-0 flex-1 rounded-full border border-stone-300 px-4 py-2 focus:border-brand focus:outline-none" placeholder={listening ? "Listening…" : `Hi ${profile.name.split(" ")[0]}, what are you craving?`}
            value={input} onChange={(e) => setInput(e.target.value)} disabled={busy} />
          {sttSupported && (
            <button type="button" disabled={busy} onClick={listening ? stopMic : startMic}
              aria-label={listening ? "Stop listening" : "Speak your message"} title={listening ? "Stop listening" : "Speak your message"}
              className={`rounded-full border px-3 disabled:opacity-50 ${listening ? "animate-pulse border-red-500 bg-red-50 text-red-600" : "hover:bg-stone-100"}`}>
              {listening ? "⏹" : "🎤"}
            </button>
          )}
          {ttsSupported && (
            <button type="button" onClick={speaking ? stopSpeaking : toggleReadAloud}
              aria-pressed={readAloud} title={speaking ? "Stop speaking" : readAloud ? "Reading replies aloud (click to turn off)" : "Read replies aloud"}
              className={`rounded-full border px-3 ${readAloud ? "border-brand bg-orange-50" : "hover:bg-stone-100"}`}>
              {speaking ? "⏹" : readAloud ? "🔊" : "🔈"}
            </button>
          )}
          <button disabled={busy || !input.trim()} className="rounded-full bg-brand px-5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Send</button>
          <button type="button" className="rounded-full border px-3 md:hidden" onClick={() => setShowCart(!showCart)}>🛒{n > 0 && ` ${n}`}</button>
        </form>
      </section>
      <div className={`${showCart ? "fixed inset-x-0 bottom-0 top-24 z-10" : "hidden"} border-l md:static md:block`}>
        <CartPanel cart={cart} budget={profile.default_budget} order={order} onCloseOrder={() => setOrder(null)} onCart={setCart} />
      </div>
    </div>
  );
}
