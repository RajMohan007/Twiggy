import { useEffect, useRef, useState, type ReactNode } from "react";

/** Opens on hover or click; stays open while focus is inside; closes on Esc or outside click. */
export default function Popover({ trigger, triggerClass, label, align = "left", panelClass = "w-72", children }: {
  trigger: ReactNode; triggerClass: string; label: string; align?: "left" | "right"; panelClass?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  const hide = () => { timer.current = setTimeout(() => { if (!ref.current?.contains(document.activeElement)) setOpen(false); }, 250); };
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={ref} className="relative" onMouseEnter={show} onMouseLeave={hide}>
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className={triggerClass}>{trigger}</button>
      {open && (
        <div className={`absolute z-30 pt-1 ${align === "right" ? "right-0" : "left-0"}`}>
          <div className={`${panelClass} max-w-[92vw] rounded-xl border border-stone-200 bg-white p-3 text-stone-800 shadow-xl`}>{children(() => setOpen(false))}</div>
        </div>
      )}
    </div>
  );
}
