"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/* Small form pieces for the planner's side panel. */

export const buttonClass = "border border-gray-300 bg-gray-100 rounded-md px-2.5 py-1.5 text-sm font-semibold hover:border-gray-500 disabled:opacity-45 disabled:cursor-not-allowed";
export const primaryClass = "border border-orange-700 bg-orange-700 text-white rounded-md px-2.5 py-1.5 text-sm font-semibold hover:bg-orange-800 disabled:opacity-45 disabled:cursor-not-allowed";
export const inputClass = "w-full px-2 py-1.5 border border-gray-300 rounded-md bg-white font-normal text-base text-gray-900";
const labelClass = "flex flex-col gap-0.5 text-xs text-gray-600 font-normal min-w-0";

const PANEL_KEY = "riks.planlosning.panel.";

/* Which sections are folded is kept in this browser. Read through a store, so the first render agrees with the server's (which can't know) and the remembered state follows right after. */
const folded = new Map<string, string>(), foldWatchers = new Set<() => void>();
const watchFolds = (tell: () => void) => { foldWatchers.add(tell); return () => { foldWatchers.delete(tell); }; };
function readFold(name: string): string | null {
  const now = folded.get(name);
  if (now !== undefined) return now;
  try { return localStorage.getItem(PANEL_KEY + name); }
  catch { return null; }
}

/**
 * A section of the side panel. With `fold` it can be folded away to its title and a one-line `summary` of what
 * is inside, and remembers in this browser whether it was open; `fold` is the name it is remembered under.
 * Without it the section is always open, for the things that are the point of the mode you are in.
 */
export function Card({ title, summary, fold, defaultOpen = true, children }: {
  title: string; summary?: ReactNode; fold?: string; defaultOpen?: boolean; children: ReactNode;
}) {
  const saved = useSyncExternalStore(watchFolds, () => (fold ? readFold(fold) : null), () => null);
  const open = saved === null ? defaultOpen : saved === "1";
  const heading = "text-xs uppercase tracking-wider text-gray-500 font-semibold";
  if (!fold) {
    return <section className="border border-gray-200 rounded-xl p-3 bg-white flex flex-col gap-2.5">
      <p className={heading}>{title}</p>
      {children}
    </section>;
  }
  const toggle = () => {
    try { localStorage.setItem(PANEL_KEY + fold, open ? "0" : "1"); }
    catch { /* private mode: it folds for now and is forgotten */ }
    folded.set(fold, open ? "0" : "1");
    for (const tell of foldWatchers) tell();
  };
  return <section className="border border-gray-200 rounded-xl bg-white">
    <button type="button" aria-expanded={open} onClick={toggle} className="w-full flex items-baseline gap-2 p-3 text-left rounded-xl hover:bg-gray-50">
      <span aria-hidden="true" className={`text-gray-400 text-xs transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
      <span className={`${heading} flex-none`}>{title}</span>
      {!open && summary && <span className="ml-auto min-w-0 truncate text-sm text-gray-600 font-normal">{summary}</span>}
    </button>
    {open && <div className="px-3 pb-3 flex flex-col gap-2.5">{children}</div>}
  </section>;
}

/** A button that opens a short list of actions under it. Closes when one is picked, on Escape, and on a click anywhere else. */
export function Menu({ label, items }: { label: string; items: { label: string; onPick?: () => void; href?: string; danger?: boolean; disabled?: boolean; title?: string }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (evt: PointerEvent) => { if (!ref.current?.contains(evt.target as Node)) setOpen(false); };
    const key = (evt: KeyboardEvent) => { if (evt.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  const row = "block w-full text-left px-3 py-1.5 text-sm font-normal hover:bg-gray-100 disabled:opacity-45 disabled:cursor-not-allowed";
  return <div ref={ref} className="relative">
    <button type="button" aria-haspopup="menu" aria-expanded={open} className={buttonClass} onClick={() => setOpen(!open)}>{label} <span aria-hidden="true" className="text-gray-500">▾</span></button>
    {open && <div role="menu" className="absolute left-0 top-full mt-1 z-20 min-w-48 py-1 rounded-md border border-gray-300 bg-white shadow-lg">
      {items.map((item) => (item.href
        ? <a key={item.label} role="menuitem" href={item.href} className={row}>{item.label}</a>
        : <button key={item.label} type="button" role="menuitem" disabled={item.disabled} title={item.title} className={`${row} ${item.danger ? "text-red-700" : ""}`}
          onClick={() => { setOpen(false); item.onPick?.(); }}>{item.label}</button>))}
    </div>}
  </div>;
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="flex gap-2 items-center text-sm font-normal">
    <input type="checkbox" className="accent-orange-700" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>;
}

/** A row of choices of which one is on. With `grid` they stand two abreast in even rows, for sets too long for one row. */
export function Segments<T extends string>({ value, options, onChange, grid = false }: { value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; grid?: boolean }) {
  return <div className={`${grid ? "grid grid-cols-2 gap-px bg-gray-300" : "flex flex-wrap"} border border-gray-300 rounded-md overflow-hidden`}>
    {options.map(([key, label]) => (
      <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
        className={`flex-1 px-2 py-1.5 text-sm font-semibold whitespace-nowrap ${value === key ? "bg-orange-700 text-white" : "bg-gray-100 hover:bg-gray-200"}`}>{label}</button>
    ))}
  </div>;
}

/**
 * A number box that only reports valid whole numbers, so half-typed values never reach the plan.
 * `onStart` fires once per visit to the box, before its first change: one undo step per edit, not per keystroke.
 */
export function NumField({ label, value, min, max, onChange, onStart }: {
  label: string; value: number; min: number; max: number; onChange: (value: number) => void; onStart: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const armed = useRef(false);
  return <label className={labelClass}>{label}
    <input type="number" inputMode="numeric" min={min} max={max} step={1} className={inputClass} value={draft ?? String(Math.round(value))}
      onFocus={() => { setDraft(String(Math.round(value))); armed.current = true; }}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value === "" || !Number.isFinite(n) || n < min || n > max) return;
        if (armed.current) { onStart(); armed.current = false; }
        onChange(Math.round(n));
      }} />
  </label>;
}

export function TextField({ label, value, maxLength, placeholder, onChange, onStart }: {
  label: string; value: string; maxLength: number; placeholder?: string; onChange: (value: string) => void; onStart: () => void;
}) {
  const armed = useRef(false);
  return <label className={labelClass}>{label}
    <input type="text" maxLength={maxLength} placeholder={placeholder} className={inputClass} value={value}
      onFocus={() => { armed.current = true; }}
      onChange={(e) => {
        if (armed.current) { onStart(); armed.current = false; }
        onChange(e.target.value.slice(0, maxLength));
      }} />
  </label>;
}
