import { useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import type { ChatMsg } from "../types";
import OrderTracker from "./OrderTracker";
import PreviewCard from "./PreviewCard";
import ToolTrace from "./ToolTrace";

export default function ChatPane({ msgs, busy, onSend }: { msgs: ChatMsg[]; busy: boolean; onSend: (t: string) => void }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);
  const lastPreviewIdx = msgs.map((m) => !!m.preview).lastIndexOf(true);
  return (
    <div className="space-y-3 overflow-y-auto p-4">
      {msgs.length === 0 && (
        <div className="rounded-xl bg-white p-4 text-sm text-stone-600 shadow-sm">
          <b>Hi! I'm Genie.</b> Try: <i>"order something spicy under ₹300 that arrives in 30 minutes, no peanuts"</i>.
          I'll always show you a preview and wait for your "yes" before ordering.
        </div>
      )}
      {msgs.map((m, i) => (
        <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
          <div className={`max-w-[92%] rounded-2xl px-3 py-2 text-sm shadow-sm ${m.role === "user" ? "bg-brand text-white" : "bg-white"}`}>
            {m.role === "assistant" && <ToolTrace tools={m.tools} />}
            {m.text && <div className="md"><ReactMarkdown>{m.text}</ReactMarkdown></div>}
            {m.streaming && !m.text && <span className="animate-pulse text-stone-400">Genie is thinking…</span>}
            {m.preview && <PreviewCard p={m.preview} onSend={onSend} disabled={busy || i !== lastPreviewIdx} />}
            {m.order && <OrderTracker order={m.order} compact />}
            {m.error && <p className="mt-1 rounded bg-red-100 px-2 py-1 text-xs text-red-700">⚠️ {m.error}</p>}
          </div>
        </div>
      ))}
      <div ref={end} />
    </div>
  );
}
