import { FormEvent, useRef, useState } from "react";
import { streamSse } from "../api";
import CartPanel from "../components/CartPanel";
import ChatPane from "../components/ChatPane";
import type { Cart, ChatMsg, Profile, ToolStep } from "../types";

export default function Chat({ profile }: { profile: Profile }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const conv = useRef<string | null>(null);

  const patchLast = (f: (m: ChatMsg) => ChatMsg) => setMsgs((ms) => ms.map((m, i) => (i === ms.length - 1 ? f(m) : m)));

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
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
        else if (event === "preview") patchLast((m) => ({ ...m, preview: data.preview }));
        else if (event === "order_update") patchLast((m) => ({ ...m, order: m.order ?? data.order }));
        else if (event === "error") patchLast((m) => ({ ...m, error: data.message }));
        else if (event === "done") patchLast((m) => ({ ...m, streaming: false }));
      }
    } catch (e) {
      patchLast((m) => ({ ...m, error: `Connection problem: ${(e as Error).message}` }));
    } finally {
      patchLast((m) => ({ ...m, streaming: false }));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => { e.preventDefault(); void send(input); };
  const n = cart?.items.reduce((a, i) => a + i.quantity, 0) ?? 0;

  return (
    <div className="grid h-full grid-cols-1 md:grid-cols-[1fr_320px]">
      <section className="flex min-h-0 flex-col">
        <div className="min-h-0 flex-1 overflow-hidden"><div className="h-full overflow-y-auto"><ChatPane msgs={msgs} busy={busy} onSend={(t) => void send(t)} /></div></div>
        <form onSubmit={submit} className="flex gap-2 border-t bg-white p-3">
          <input className="min-w-0 flex-1 rounded-full border border-stone-300 px-4 py-2 focus:border-brand focus:outline-none" placeholder={`Hi ${profile.name.split(" ")[0]}, what are you craving?`}
            value={input} onChange={(e) => setInput(e.target.value)} disabled={busy} />
          <button disabled={busy || !input.trim()} className="rounded-full bg-brand px-5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Send</button>
          <button type="button" className="rounded-full border px-3 md:hidden" onClick={() => setShowCart(!showCart)}>🛒{n > 0 && ` ${n}`}</button>
        </form>
      </section>
      <div className={`${showCart ? "fixed inset-x-0 bottom-0 top-24 z-10" : "hidden"} border-l md:static md:block`}>
        <CartPanel cart={cart} budget={profile.default_budget} />
      </div>
    </div>
  );
}
