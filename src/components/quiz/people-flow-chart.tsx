"use client";

import { useRef, useState } from "react";
import type { PersonFlow } from "@/lib/quiz-stats";
import { niceStep, useWidth } from "./progress-chart";

type Mode = "inOut" | "net" | "left";

const HEIGHT = 320;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 44 };
const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
const monthLabel = (month: string, long = false) => {
  const [year, m] = month.split("-").map(Number);
  const name = MONTHS[(m ?? 1) - 1] ?? month;
  return long ? `${name} ${year}` : name;
};

/**
 * One line per person over the months. "In och ut" mirrors the bar chart: new quotes above
 * zero (solid), quizzed ones below (dashed), so each person keeps one colour for both.
 */
export function PeopleFlowChart({ people }: { people: PersonFlow[] }) {
  const [mode, setMode] = useState<Mode>("inOut");
  const [hovered, setHovered] = useState<number | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);
  const width = useWidth(containerRef);

  const months = people[0]?.months.map(m => m.month) ?? [];
  const lines = people.filter(p => !hidden.has(p.key)).flatMap(p => {
    if (mode === "inOut") {
      return [
        { key: `${p.key}-in`, person: p, dashed: false, values: p.months.map(m => m.added) },
        { key: `${p.key}-out`, person: p, dashed: true, values: p.months.map(m => -m.quizzed) },
      ];
    }
    return [{
      key: p.key,
      person: p,
      dashed: false,
      values: p.months.map(m => (mode === "net" ? m.added - m.quizzed : m.left)),
    }];
  });

  function toggle(key: string) {
    setHidden(previous => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  const values = lines.flatMap(l => l.values);
  const maxUp = Math.max(1, ...values);
  const maxDown = Math.max(0, ...values.map(v => -v));
  const step = niceStep(Math.max(maxUp, maxDown) / (maxDown > 0 ? 3 : 5));
  const yMax = step * Math.ceil(maxUp / step);
  const yMin = -step * Math.ceil(maxDown / step);

  const innerW = Math.max(0, width - MARGIN.left - MARGIN.right);
  const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const slot = months.length ? innerW / months.length : 0;
  const x = (i: number) => MARGIN.left + slot * (i + 0.5);
  const y = (v: number) => MARGIN.top + ((yMax - v) / (yMax - yMin)) * innerH;
  const ticks = Array.from({ length: Math.round((yMax - yMin) / step) + 1 }, (_, i) => yMin + i * step);
  const labelEvery = Math.max(1, Math.ceil(28 / Math.max(1, slot)));

  const modes = [
    ["inOut", "In och ut"],
    ["net", "Netto"],
    ["left", "Kvar"],
  ] as const;

  const rows = hovered === null ? [] : people
    .filter(p => !hidden.has(p.key))
    .map(p => ({ person: p, month: p.months[hovered] }))
    .filter((r): r is { person: PersonFlow; month: NonNullable<typeof r.month> } => !!r.month)
    .sort((a, b) => mode === "left"
      ? b.month.left - a.month.left
      : b.month.added - b.month.quizzed - (a.month.added - a.month.quizzed));
  const activeMonth = hovered === null ? null : people[0]?.months[hovered];

  return <div className="flex flex-col gap-y-3">
    <div className="flex flex-row flex-wrap items-center justify-between gap-3">
      <ul className="flex flex-row flex-wrap gap-x-4 gap-y-1 text-sm">
        {people.map(p => (
          <li key={p.key}>
            <button
              type="button"
              aria-pressed={!hidden.has(p.key)}
              title={hidden.has(p.key) ? `Visa ${p.name}` : `Dölj ${p.name}`}
              onClick={() => toggle(p.key)}
              className={`flex flex-row items-center gap-x-1.5 font-normal transition-opacity ${hidden.has(p.key) ? "opacity-40 line-through" : "hover:opacity-70"}`}
            >
              <span className="inline-block w-4 h-0.5 rounded-full" style={{ backgroundColor: p.color }} />
              {p.name}
            </button>
          </li>
        ))}
      </ul>
      <div role="group" aria-label="Visa" className="flex flex-row text-sm border border-gray-300 rounded-sm overflow-hidden">
        {modes.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
            className={`px-3 py-1 transition-colors ${mode === value ? "bg-gray-800 text-white font-normal" : "hover:bg-gray-100"}`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>

    <div ref={containerRef} className="relative w-full">
      {width > 0 && <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={{
          inOut: "Nya och quizzade citat per månad, per person",
          net: "Nya minus quizzade citat per månad, per person",
          left: "Citat kvar att quizza, per person",
        }[mode]}
        onPointerMove={event => {
          if (!slot) return;
          const px = event.clientX - event.currentTarget.getBoundingClientRect().left;
          setHovered(Math.min(months.length - 1, Math.max(0, Math.floor((px - MARGIN.left) / slot))));
        }}
        onPointerLeave={() => setHovered(null)}
        className="touch-none select-none"
      >
        {ticks.map(v => (
          <g key={v}>
            <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#c3c2b7" : "#e1e0d9"} strokeWidth={1} />
            <text x={MARGIN.left - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill="#898781" className="tabular-nums">
              {mode === "left" ? v : signed(v)}
            </text>
          </g>
        ))}
        {months.map((month, i) => (months.length - 1 - i) % labelEvery === 0 && (
          <text key={month} x={x(i)} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill="#898781">
            {monthLabel(month)}
          </text>
        ))}

        {hovered !== null && (
          <line x1={x(hovered)} x2={x(hovered)} y1={MARGIN.top} y2={MARGIN.top + innerH} stroke="#c3c2b7" strokeWidth={1} />
        )}

        {lines.map(l => (
          <g key={l.key}>
            <path
              d={l.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")}
              fill="none"
              stroke={l.person.color}
              strokeWidth={2}
              strokeDasharray={l.dashed ? "5 4" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {hovered !== null && l.values[hovered] !== undefined && (
              <circle cx={x(hovered)} cy={y(l.values[hovered] ?? 0)} r={4} fill={l.person.color} stroke="white" strokeWidth={2} />
            )}
          </g>
        ))}
      </svg>}

      {hovered !== null && activeMonth && rows.length > 0 && (
        <div
          className="absolute top-2 pointer-events-none bg-white border border-gray-200 shadow-sm rounded-sm px-3 py-2 text-sm"
          style={x(hovered) > width / 2 ? { right: width - x(hovered) + 12 } : { left: x(hovered) + 12 }}
        >
          <p className="opacity-60 whitespace-nowrap">{monthLabel(activeMonth.month, true)}{activeMonth.partial ? " (hittills)" : ""}</p>
          <table className="tabular-nums whitespace-nowrap">
            <thead className="opacity-60 text-xs">
              <tr>
                <th />
                <th className="text-right font-normal ps-3">In</th>
                <th className="text-right font-normal ps-3">Ut</th>
                <th className="text-right font-normal ps-3">Netto</th>
                <th className="text-right font-normal ps-3">Kvar</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ person, month }) => (
                <tr key={person.key}>
                  <td className="flex flex-row items-center gap-x-2 pe-1">
                    <span className="inline-block w-3 h-0.5 rounded-full" style={{ backgroundColor: person.color }} />
                    <span className="opacity-70">{person.name}</span>
                  </td>
                  <td className="text-right ps-3">{signed(month.added)}</td>
                  <td className="text-right ps-3">{signed(-month.quizzed)}</td>
                  <td className="text-right ps-3 font-semibold">{signed(month.added - month.quizzed)}</td>
                  <td className="text-right ps-3 opacity-60">{month.left}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  </div>;
}
