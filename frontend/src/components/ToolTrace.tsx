import type { ToolStep } from "../types";

export default function ToolTrace({ tools }: { tools: ToolStep[] }) {
  if (!tools.length) return null;
  return (
    <details className="mt-1 rounded-lg border border-stone-200 bg-stone-50 text-xs">
      <summary className="cursor-pointer select-none px-2 py-1 text-stone-500">🔧 {tools.length} tool call{tools.length > 1 ? "s" : ""}</summary>
      <ul className="space-y-1 p-2">
        {tools.map((t) => (
          <li key={t.id} className="rounded border bg-white p-1.5">
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${t.ok === undefined ? "animate-pulse bg-amber-400" : t.ok ? "bg-green-500" : "bg-red-500"}`} />
              <code className="font-semibold">{t.name}</code>
              <span className={t.ok === false ? "text-red-600" : "text-stone-500"}>{t.summary ?? "running…"}</span>
            </div>
            <pre className="mt-1 overflow-x-auto text-[11px] text-stone-500">{JSON.stringify(t.args)}</pre>
          </li>
        ))}
      </ul>
    </details>
  );
}
