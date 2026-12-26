import { useState } from "react";

export function Tile({ on, icon, label, sub, wide, onClick }: { on: boolean; icon: string; label: string; sub?: string; wide?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`flex flex-col items-center gap-1 rounded-2xl border-2 p-3 text-sm font-medium transition ${wide ? "col-span-full" : ""} ${on ? "border-brand bg-brand-light" : "border-stone-200 bg-white hover:border-brand/50"}`}>
      <span className="text-3xl">{icon}</span>{label}{sub && <span className="text-xs font-normal text-stone-500">{sub}</span>}
    </button>
  );
}

const CORE = [
  { id: "dairy", label: "Dairy", icon: "🥛" }, { id: "gluten", label: "Gluten", icon: "🌾" }, { id: "soy", label: "Soy", icon: "🫘" },
  { id: "peanut", label: "Peanut", icon: "🥜" }, { id: "tree_nut", label: "Tree nuts", icon: "🌰" },
  { id: "egg", label: "Egg", icon: "🥚" }, { id: "shellfish", label: "Shellfish", icon: "🦐" },
];
/** Not tagged in the menu data, so Genie avoids them by dish name and by the instructions it is given. */
const MORE = [
  { id: "fish", icon: "🐟" }, { id: "sesame", icon: "🌱" }, { id: "mustard", icon: "🟡" }, { id: "mushroom", icon: "🍄" },
  { id: "garlic", icon: "🧄" }, { id: "onion", icon: "🧅" }, { id: "coconut", icon: "🥥" }, { id: "tomato", icon: "🍅" },
  { id: "corn", icon: "🌽" }, { id: "chocolate", icon: "🍫" }, { id: "strawberry", icon: "🍓" }, { id: "mango", icon: "🥭" },
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const MAX_CUSTOM = 10;

export default function AllergenPicker({ allergens, custom, onChange }: {
  allergens: string[]; custom: string[]; onChange: (allergens: string[], custom: string[]) => void;
}) {
  const [more, setMore] = useState(custom.length > 0);
  const [text, setText] = useState(""); const [err, setErr] = useState("");
  const flip = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const typed = custom.filter((c) => !MORE.some((m) => m.id === c));

  const add = () => {
    const v = text.toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
    if (v.length < 2) return setErr("Type the food you're allergic to (letters only, at least 2).");
    if (custom.length >= MAX_CUSTOM && !custom.includes(v)) return setErr(`You can add up to ${MAX_CUSTOM} extra allergens.`);
    setErr(""); setText("");
    if (!custom.includes(v)) onChange(allergens, [...custom, v]);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {CORE.map((a) => <Tile key={a.id} on={allergens.includes(a.id)} icon={a.icon} label={a.label} onClick={() => onChange(flip(allergens, a.id), custom)} />)}
        <Tile on={more} icon={more ? "➖" : "➕"} label={more ? "Fewer" : "More options"} onClick={() => setMore(!more)} />
      </div>
      {more && (
        <div className="space-y-3 rounded-2xl border border-stone-200 bg-white/60 p-3">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {MORE.map((a) => <Tile key={a.id} on={custom.includes(a.id)} icon={a.icon} label={cap(a.id)} onClick={() => onChange(allergens, flip(custom, a.id))} />)}
          </div>
          <div>
            <p className="mb-1 text-sm font-medium">Something else? Type it and Genie will remember.</p>
            <div className="flex gap-2">
              <input value={text} maxLength={30} onChange={(e) => { setText(e.target.value); setErr(""); }} placeholder="e.g. kiwi, cinnamon"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 focus:border-brand focus:outline-none" />
              <button type="button" onClick={add} className="rounded-lg bg-brand px-4 font-semibold text-white hover:bg-brand-dark">Add</button>
            </div>
            {err && <p className="mt-1 text-sm text-red-600">{err}</p>}
            {typed.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {typed.map((c) => (
                  <span key={c} className="flex items-center gap-1 rounded-full border border-brand bg-brand-light py-1 pl-3 pr-1 text-sm">
                    {cap(c)}<button type="button" aria-label={`Remove ${c}`} onClick={() => onChange(allergens, custom.filter((x) => x !== c))} className="rounded-full px-2 text-stone-500 hover:text-red-600">×</button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
