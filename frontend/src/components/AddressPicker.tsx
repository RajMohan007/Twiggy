import { useEffect, useRef, useState } from "react";

export const CITIES: Record<string, [number, number]> = {
  Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777], Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867], Pune: [18.5204, 73.8567], Chennai: [13.0827, 80.2707],
};
export interface Place { label: string; lat: number; lng: number; city: string; pin?: string }
export interface AddressValue { place: Place | null; details: string; pin?: string }

export const PinIcon = ({ className = "h-4 w-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" /></svg>
);
/** Map pin with a ring and a ground target, in the brand oranges. */
export const LocationImage = ({ className = "h-7 w-6" }: { className?: string }) => (
  <svg viewBox="0 0 48 58" className={className} aria-hidden>
    <ellipse cx="24" cy="50" rx="20" ry="6" fill="#E56F0C" /><ellipse cx="24" cy="50" rx="12" ry="3.6" fill="#fff" /><ellipse cx="24" cy="50" rx="6.5" ry="2" fill="#D6D3D1" />
    <path d="M24 3C14 3 7.5 10.5 7.5 19.5 7.5 31 24 49 24 49s16.5-18 16.5-29.5C40.5 10.5 34 3 24 3Z" fill="#E56F0C" />
    <path d="M24 6.5c-8 0-13.3 6-13.3 13 0 9.2 13.3 24.2 13.3 24.2s13.3-15 13.3-24.2c0-7-5.3-13-13.3-13Z" fill="#FC8019" stroke="#fff" strokeWidth="1.6" />
    <circle cx="24" cy="19.5" r="5.5" fill="none" stroke="#fff" strokeWidth="2.6" />
  </svg>
);
export const GpsIcon = ({ className = "h-4 w-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.5" fill="currentColor" /><path d="M12 1v3M12 20v3M1 12h3M20 12h3" /></svg>
);

const km = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
/** Nearest city we serve within 60 km (covers suburbs like Whitefield or Navi Mumbai), else null. */
export function servedCity(lat: number, lng: number): string | null {
  const [name, d] = Object.entries(CITIES).map(([n, c]) => [n, km([lat, lng], c)] as [string, number]).sort((a, b) => a[1] - b[1])[0];
  return d <= 60 ? name : null;
}

interface Nominatim { display_name: string; lat: string; lon: string; address?: Record<string, string> }
const NOM = "https://nominatim.openstreetmap.org";
const PIN_RE = /^[1-9]\d{5}$/;
const shortLabel = (r: Nominatim) => r.display_name.split(", ").filter((p) => p !== "India" && !/^\d{6}$/.test(p)).slice(0, 5).join(", ");
const toPlace = (r: Nominatim): Place => {
  const lat = Number(r.lat), lng = Number(r.lon);
  const pin = (r.address?.postcode ?? "").replace(/\s/g, ""); const ok = PIN_RE.test(pin);
  return { label: shortLabel(r) + (ok ? `, ${pin}` : ""), pin: ok ? pin : undefined, lat, lng, city: servedCity(lat, lng) ?? (r.address?.city || r.address?.town || r.address?.state_district || "Unknown") };
};

/** Returns an error message for the current value, or "" when it is deliverable. */
export type Part = "place" | "details" | "both";
export function addressError(v: AddressValue, part: Part = "both"): string {
  if (part !== "details") {
    if (!v.place) return "Choose your city, then search and pick your area.";
    if (!servedCity(v.place.lat, v.place.lng)) return `Sorry, we don't deliver to ${v.place.city} yet. We're currently serving only in ${Object.keys(CITIES).join(", ")}. Sorry for the inconvenience. Please choose a different location if you need.`;
  }
  if (part !== "details" && v.pin && !PIN_RE.test(v.pin)) return "Enter a valid 6-digit PIN code.";
  if (part !== "place" && v.details.trim().length < 3) return "Add your flat / house number or a landmark so the rider can find you.";
  return "";
}

/** Split a saved "details, area" line back into its two parts. */
export function splitLine(line: string, lat: number, lng: number, city: string): AddressValue {
  const i = line.indexOf(", ");
  return i < 0 ? { place: { label: line, lat, lng, city }, details: line } : { place: { label: line.slice(i + 2), lat, lng, city }, details: line.slice(0, i) };
}

export default function AddressPicker({ value, onChange, part = "both", onEdit }: { value: AddressValue; onChange: (v: AddressValue) => void; part?: Part; onEdit?: () => void }) {
  const [q, setQ] = useState(value.place?.label ?? "");
  const [opts, setOpts] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [touched, setTouched] = useState(false);
  const seq = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const [city, setCity] = useState<string | null>(() => (value.place ? servedCity(value.place.lat, value.place.lng) : null));
  const picked = useRef(value.place?.label ?? "");

  useEffect(() => {
    if (!city || q.trim().length < 3 || q === picked.current) { setOpts([]); return; }
    const id = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const [la, ln] = CITIES[city], box = `${ln - 0.4},${la + 0.4},${ln + 0.4},${la - 0.4}`; // search only inside the chosen city
        const r = await fetch(`${NOM}/search?format=jsonv2&addressdetails=1&countrycodes=in&limit=5&viewbox=${box}&bounded=1&q=${encodeURIComponent(q)}`);
        const data: Nominatim[] = await r.json();
        if (id === seq.current) { setOpts(data.map(toPlace)); setOpen(true); }
      } catch { if (id === seq.current) setOpts([]); } finally { if (id === seq.current) setLoading(false); }
    }, 500);
    return () => clearTimeout(t);
  }, [q, city]);

  const pick = (p: Place) => { setCity(servedCity(p.lat, p.lng)); picked.current = p.label; setQ(p.label); setOpts([]); setOpen(false); setMsg(""); onChange({ ...value, place: p, pin: p.pin ?? value.pin }); };

  const pinSeq = useRef(0);
  const onPin = async (raw: string) => {
    const d = raw.replace(/\D/g, "").slice(0, 6);
    onChange({ ...value, pin: d }); setMsg("");
    if (d.length < 6) return;
    if (!PIN_RE.test(d)) return setMsg("Enter a valid 6-digit PIN code.");
    const id = ++pinSeq.current; setLoading(true);
    try {
      const r = await fetch(`${NOM}/search?format=jsonv2&addressdetails=1&countrycodes=in&limit=1&postalcode=${d}`);
      const [hit]: Nominatim[] = await r.json();
      if (id !== pinSeq.current) return;
      if (!hit) return setMsg(`We couldn't find PIN ${d}. Search your area instead.`);
      const p = toPlace(hit); const c = servedCity(p.lat, p.lng);
      if (!c) return setMsg(`PIN ${d} is outside the cities we serve (${Object.keys(CITIES).join(", ")}).`);
      if (city && c !== city) return setMsg(`PIN ${d} is in ${c}, not ${city}. Pick ${c} or check the PIN.`);
      pick({ ...p, pin: d, label: p.label.includes(d) ? p.label : `${p.label}, ${d}` });
    } catch { if (id === pinSeq.current) setMsg("Couldn't look up that PIN. Search your area instead."); } finally { if (id === pinSeq.current) setLoading(false); }
  };

  const locate = () => {
    if (!navigator.geolocation) return setMsg("Your browser can't share location. Type your address instead.");
    setLoading(true); setMsg("");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const r = await fetch(`${NOM}/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${coords.latitude}&lon=${coords.longitude}`);
        const data: Nominatim = await r.json();
        pick(data.display_name ? { ...toPlace(data), lat: coords.latitude, lng: coords.longitude, city: servedCity(coords.latitude, coords.longitude) ?? toPlace(data).city }
          : { label: "Current location", lat: coords.latitude, lng: coords.longitude, city: servedCity(coords.latitude, coords.longitude) ?? "Unknown" });
      } catch { setMsg("Couldn't look up your address. Type it instead."); } finally { setLoading(false); }
    }, (e) => { setLoading(false); setMsg(e.code === e.PERMISSION_DENIED ? "Location permission denied. Type your address instead." : "Couldn't get your location. Type your address instead."); },
    { enableHighAccuracy: true, timeout: 10000 });
  };

  const err = touched ? addressError(value, part) : "";
  const box = "w-full rounded-lg border border-stone-300 px-3 py-2 focus:border-brand focus:outline-none";
  const chip = (edit: () => void) => value.place && (
    <div className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-1.5 text-sm text-green-800">
      <span className="flex flex-1 items-start gap-1.5"><PinIcon className="mt-0.5 h-4 w-4 shrink-0" />{value.place.label}</span>
      <button type="button" onClick={edit} aria-label="Edit address" title="Edit address" className="rounded-full p-1.5 text-green-800 hover:bg-green-100">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
      </button>
    </div>
  );
  const detailsInput = (
    <input className={box} placeholder="Flat / house no., floor, landmark" autoComplete="address-line2" value={value.details} maxLength={80}
      onChange={(e) => onChange({ ...value, details: e.target.value })} onBlur={() => setTouched(true)} />
  );
  if (part === "details") return (
    <div className="space-y-3">
      {onEdit ? chip(onEdit) : value.place && <p className="flex items-start gap-1.5 rounded-lg bg-green-50 px-3 py-1.5 text-sm text-green-800"><PinIcon className="mt-0.5 h-4 w-4 shrink-0" />{value.place.label}</p>}
      {detailsInput}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </div>
  );
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-sm font-medium">Choose your city</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="City">
          {Object.keys(CITIES).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={city === c}
              onClick={() => { if (c === city) return; setCity(c); setQ(""); picked.current = ""; setOpts([]); setMsg(""); if (value.place) onChange({ ...value, place: null }); setTimeout(() => searchRef.current?.focus(), 0); }}
              className={`rounded-full border px-3 py-1 text-sm ${city === c ? "border-brand bg-brand text-white" : "border-stone-300 bg-white hover:border-brand"}`}>{c}</button>
          ))}
        </div>
      </div>
      <div className="relative">
        <input ref={searchRef} className={box + " disabled:bg-stone-100"} placeholder={city ? `Search area, street or landmark in ${city}` : "Pick a city first"} disabled={!city} autoComplete="off" value={q} maxLength={120}
          onChange={(e) => { setQ(e.target.value); setOpen(true); if (value.place) onChange({ ...value, place: null }); }}
          onFocus={() => setOpen(true)} onBlur={() => { setTimeout(() => setOpen(false), 150); setTouched(true); }} />
        {open && opts.length > 0 && (
          <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-stone-200 bg-white shadow-lg">
            {opts.map((p, i) => (
              <li key={i}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)} className="flex w-full gap-2 px-3 py-2 text-left text-sm hover:bg-brand-light">
                <PinIcon className="mt-0.5 h-4 w-4 shrink-0 text-brand" /><span>{p.label}</span></button></li>
            ))}
          </ul>
        )}
      </div>
      {chip(() => { setQ(""); picked.current = ""; onChange({ ...value, place: null }); setTimeout(() => searchRef.current?.focus(), 0); })}
      {part === "both" && detailsInput}
      <input className={box + " !w-44"} placeholder="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} aria-label="PIN code"
        value={value.pin ?? ""} onChange={(e) => void onPin(e.target.value)} onBlur={() => setTouched(true)} />
      <div className="flex items-center gap-2 text-xs text-stone-400"><span className="h-px flex-1 bg-stone-200" />or<span className="h-px flex-1 bg-stone-200" /></div>
      <button type="button" onClick={locate} disabled={loading}
        className="mx-auto flex items-center gap-2 rounded-full border-2 border-brand bg-white py-1.5 pl-2.5 pr-4 text-sm font-semibold text-brand-dark hover:bg-brand-light disabled:opacity-60">
        <LocationImage />{loading ? "Finding…" : "Use Current Location"}
      </button>
      {(msg || err) && <p className="text-sm text-red-600">{msg || err}</p>}
    </div>
  );
}
