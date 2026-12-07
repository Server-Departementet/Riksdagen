"use client";

import type { Dispatch, SetStateAction } from "react";
import { useEffect, useMemo, useState } from "react";
import type { Place, PlanData } from "@/lib/planner/plan";
import { compassPoint } from "@/lib/planner/compass";
import type { Aspect, Day, DaySun, Span, SunPos } from "@/lib/planner/sun";
import {
  PLACES, SEASONS, aspects, clockText, dateOf, dayOf, daySun, daysIn, durationText, lightPatches, litArea, nowMinute, placeOf, shinesIn,
  spanMinutes, spanText, sunSpans, todayDay,
} from "@/lib/planner/sun";
import { Card, Check, buttonClass, inputClass } from "@/components/planner/controls";

/* The sun simulation: its section in the side panel, the light it lays on the 2D plan, and the sky chart in the
   stage's corner. The astronomy and the geometry are in lib/planner/sun.ts. */

/** What the simulation is set to. Kept by the planner and never saved: it is a way of looking, not part of the plan. */
export type SunSim = { on: boolean; day: Day; minute: number };
export const startSim = (): SunSim => ({ on: false, day: todayDay(), minute: Math.round(nowMinute() / 5) * 5 });

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const dayText = (day: Day) => { const { month, date } = dateOf(day); return `${date} ${MONTHS[month - 1] ?? ""}`; };
const degrees = (value: number) => `${Math.round(value)}°`;
const SEASON_SHORT: Record<(typeof SEASONS)[number]["key"], string> = { spring: "Vår", summer: "Sommar", autumn: "Höst", winter: "Vinter" };

/** Everything the simulation works out for a plan and a setting, shared by the panel, the plan and the sky chart. */
export type SunView = {
  place: Place; day: DaySun; pos: SunPos; aspects: Aspect[];
  /** The four turning days of the chosen year */
  seasons: { key: string; name: string; day: Day; sun: DaySun }[];
};

/** Null when the plan has no bearing: nothing about the sun can be said then. */
export function useSunView(plan: PlanData | null | undefined, sim: SunSim): SunView | null {
  const bearing = plan?.bearing, lat = plan?.place?.lat, lon = plan?.place?.lon;
  const place = useMemo(() => (lat !== undefined && lon !== undefined ? { lat, lon } : placeOf(undefined)), [lat, lon]);
  const { year, day: dayNo } = sim.day;
  const day = useMemo(() => daySun({ year, day: dayNo }, place), [year, dayNo, place]);
  const seasons = useMemo(() => SEASONS.map((s) => { const d = dayOf(year, s.month, s.date); return { key: s.key, name: s.name, day: d, sun: daySun(d, place) }; }), [year, place]);
  // The windows only move when the drawing does, not when furniture is pushed around.
  const groups = useMemo(() => (plan && bearing !== undefined ? aspects(plan) : []), [plan?.walls, plan?.windows, plan?.slants, bearing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!plan || bearing === undefined) return null;
  return { place, day, pos: day.track[Math.min(1439, Math.max(0, Math.round(sim.minute)))] as SunPos, aspects: groups, seasons };
}

const spansText = (list: Span[]) => (list.length ? `${list.map(spanText).join(", ")} (${durationText(spanMinutes(list))})` : "ingen direkt sol");
const upText = (sun: DaySun) => (sun.up.length === 0 ? "solen går inte upp" : sun.up[0]?.[0] === 0 && sun.up[0]?.[1] === 1440 ? "solen går inte ner" : sun.up.map(spanText).join(", "));
const aspectName = (a: Aspect) => `${compassPoint(a.bearing)} (${degrees(a.bearing)})`;

/**
 * The simulation's section of the side panel: which day and what time, where the sun then stands, when it shines
 * in through each group of windows, and the same for the four days the year turns on.
 */
export function SunCard({ plan, sim, setSim, view, editable, onPlace, turned = 0 }: {
  plan: PlanData; sim: SunSim; setSim: Dispatch<SetStateAction<SunSim>>; view: SunView | null; editable: boolean; onPlace: (place: Place) => void;
  /** How far the plan is turned on screen, in degrees clockwise: the 3D view's camera. The sky chart turns with it. */
  turned?: number;
}) {
  const [playing, setPlaying] = useState(false);
  const up = view?.day.up ?? [];
  const from = up[0]?.[0] ?? 0, to = up[up.length - 1]?.[1] ?? 1440;

  // Playing runs the clock from sunrise to sunset in about ten seconds.
  useEffect(() => {
    if (!playing) return;
    const step = Math.max(2, Math.round((to - from) / 160));
    const timer = setInterval(() => {
      setSim((s) => {
        if (s.minute + step >= Math.min(to, 1439)) { setPlaying(false); return { ...s, minute: Math.min(to, 1439) }; }
        return { ...s, minute: s.minute + step };
      });
    }, 60);
    return () => clearInterval(timer);
  }, [playing, from, to, setSim]);

  if (!view) {
    return <Card title="Sol" fold="sun" defaultOpen={false} summary="kräver väderstreck">
      <p className="text-sm text-gray-600 font-normal">Ange under Lägenheten åt vilket håll ritningen är vänd, så går det att se hur solen faller in under dagen och året.</p>
    </Card>;
  }

  const { pos, day } = view;
  const here = placeOf(plan.place);
  const set = (patch: Partial<SunSim>) => setSim((s) => ({ ...s, on: true, ...patch }));
  const chip = "flex-1 border border-gray-300 rounded-md py-1 text-xs font-semibold";
  const lit = sim.on && pos.altitude > 0 ? litArea(lightPatches(plan, pos)) : 0;
  const play = () => {
    if (playing) { setPlaying(false); return; }
    // From sunrise, unless the clock already stands somewhere in the day.
    setSim((s) => ({ ...s, on: true, minute: s.minute >= from && s.minute < to - 5 ? s.minute : from }));
    setPlaying(true);
  };

  return <Card title="Sol" fold="sun" defaultOpen={false} summary={sim.on ? `${dayText(sim.day)} kl ${clockText(sim.minute)}` : "solens gång, dag och år"}>
    <Check label="Visa solen på ritningen" checked={sim.on} onChange={(on) => { setSim((s) => ({ ...s, on })); if (!on) setPlaying(false); }} />
    <SunDial plan={plan} view={view} turned={turned} />

    <label className="flex flex-col gap-0.5 text-xs text-gray-600 font-normal">Dag: {dayText(sim.day)}
      <input type="range" min={1} max={daysIn(sim.day.year)} step={1} value={sim.day.day} className="accent-orange-700"
        onChange={(e) => set({ day: { year: sim.day.year, day: Number(e.target.value) } })} />
    </label>
    <div className="flex gap-1" role="group" aria-label="Hoppa till en dag">
      <button type="button" className={`${chip} bg-gray-100 hover:border-gray-500`} onClick={() => set({ day: todayDay() })}>Idag</button>
      {view.seasons.map((s) => {
        const on = s.day.day === sim.day.day && s.day.year === sim.day.year;
        return <button key={s.key} type="button" aria-pressed={on} title={`${s.name}, ${dayText(s.day)}`}
          className={`${chip} ${on ? "bg-orange-700 border-orange-700 text-white" : "bg-gray-100 hover:border-gray-500"}`}
          onClick={() => set({ day: s.day })}>{SEASON_SHORT[s.key as keyof typeof SEASON_SHORT]}</button>;
      })}
    </div>

    <label className="flex flex-col gap-0.5 text-xs text-gray-600 font-normal">Klockan {clockText(sim.minute)}
      <input type="range" min={0} max={1435} step={5} value={sim.minute} className="accent-orange-700"
        onChange={(e) => { setPlaying(false); set({ minute: Number(e.target.value) }); }} />
    </label>
    <button type="button" className={`${buttonClass} self-start`} disabled={!up.length} onClick={play}>{playing ? "⏸ Pausa" : "▶ Spela dagen"}</button>

    <div className="text-sm font-normal flex flex-col gap-0.5" aria-live="off">
      <p>{pos.altitude > 0
        ? <>Solen står i <span className="font-semibold">{compassPoint(pos.azimuth)}</span> ({degrees(pos.azimuth)}), <span className="font-semibold">{degrees(pos.altitude)}</span> över horisonten.</>
        : "Solen är nere."}</p>
      <p className="text-gray-600">Uppe: {upText(day)}{up.length > 0 && <> · högst {degrees(day.top)} kl {clockText(day.noon)}</>}</p>
      {sim.on && pos.altitude > 0 && <p className="text-gray-600">{lit >= 0.05 ? `Sol på ca ${lit.toFixed(1).replace(".", ",")} m² golv just nu.` : "Ingen sol på golvet just nu."}</p>}
    </div>

    <div className="border-t border-gray-200 pt-2 flex flex-col gap-1">
      <p className="text-xs text-gray-600 font-normal">Sol in genom fönstren {dayText(sim.day)}</p>
      {view.aspects.length === 0 && <p className="text-sm text-gray-600 font-normal">Inga fönster är ritade än.</p>}
      {view.aspects.map((a) => {
        const now = a.openings.some((o) => shinesIn(o, pos));
        return <p key={a.bearing} className="text-sm font-normal">
          <span className={now ? "font-semibold text-orange-800" : "font-semibold"}>Mot {aspectName(a)}{now && " ☀"}</span>: {spansText(sunSpans(a, day))}
        </p>;
      })}
    </div>

    <details className="border-t border-gray-200 pt-2">
      <summary className="cursor-pointer select-none text-sm font-semibold">Året runt</summary>
      <div className="flex flex-col gap-2 pt-2">
        {view.seasons.map((s) => (
          <div key={s.key} className="text-sm font-normal">
            <p><span className="font-semibold">{s.name}</span> <span className="text-gray-600">{dayText(s.day)}</span></p>
            <p className="text-gray-600">Uppe: {upText(s.sun)}{s.sun.up.length > 0 && <> · högst {degrees(s.sun.top)}</>}</p>
            {view.aspects.map((a) => <p key={a.bearing} className="pl-3">Mot {compassPoint(a.bearing)}: {spansText(sunSpans(a, s.sun))}</p>)}
          </div>
        ))}
      </div>
    </details>

    <label className="flex flex-col gap-0.5 text-xs text-gray-600 font-normal border-t border-gray-200 pt-2">Ort
      {editable
        ? <select className={inputClass} value={here.name} onChange={(e) => { const p = PLACES.find((q) => q.name === e.target.value); if (p) onPlace({ lat: p.lat, lon: p.lon }); }}>
          {PLACES.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
        : <span className="text-sm text-gray-900">{here.name}</span>}
    </label>
    <p className="text-xs text-gray-500 font-normal">Räknat för fri himmel och svensk tid. Hus, träd och balkonger utanför skuggar mer, och möbler kastar ingen skugga här.</p>
  </Card>;
}

/** The floor the sun lights, laid over the 2D plan. Nothing when the sun is down or shines in nowhere. */
export function SunLight({ plan, pos }: { plan: PlanData; pos: SunPos }) {
  const patches = useMemo(() => lightPatches(plan, pos), [plan, pos]);
  if (!patches.length) return null;
  const d = patches.map((q) => `M${q.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}Z`).join("");
  // Multiplied onto what lies under it, so furniture and floor both stay readable in the light.
  return <path d={d} fill="#ffc21a" fillOpacity={0.6} stroke="#e8a100" strokeOpacity={0.5} strokeWidth={0.6} style={{ pointerEvents: "none", mixBlendMode: "multiply" }} />;
}

const DIAL = 78;

/**
 * The sky seen from above, turned the way the plan is on screen: the rim is the horizon, the middle is straight up. On it
 * the sun's course for the chosen day with the hours marked, the courses of the four turning days of the year
 * behind it, where the sun stands now, and on the rim which ways the windows look.
 */
function SunDial({ plan, view, turned }: { plan: PlanData; view: SunView; turned: number }) {
  const bearing = plan.bearing ?? 0;
  const at = (azimuth: number, altitude: number, radius = DIAL * (1 - Math.max(0, altitude) / 90)) => {
    const a = ((azimuth - bearing + turned) * Math.PI) / 180;
    return { x: Math.sin(a) * radius, y: -Math.cos(a) * radius };
  };
  const course = (sun: DaySun) => sun.up.map(([from, to]) => {
    const pts: SunPos[] = [];
    for (let m = from; m < to; m += 10) pts.push(sun.track[m] as SunPos);
    pts.push(sun.track[Math.min(1439, to - 1)] as SunPos);
    return pts.map((p) => at(p.azimuth, p.altitude)).map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
  }).join("");
  const hours = [3, 6, 9, 12, 15, 18, 21].filter((h) => (view.day.track[h * 60] as SunPos).altitude > 1);
  const now = at(view.pos.azimuth, view.pos.altitude), isUp = view.pos.altitude > 0;
  const arc = (a: Aspect) => {
    const p = at(a.bearing - 14, 0, DIAL + 3), q = at(a.bearing + 14, 0, DIAL + 3);
    return `M${p.x.toFixed(1)} ${p.y.toFixed(1)}A${DIAL + 3} ${DIAL + 3} 0 0 1 ${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
  };
  return <div className="self-center w-56 max-w-full select-none">
    <svg viewBox="-100 -100 200 200" className="block w-full" role="img"
      aria-label={isUp ? `Solen står i ${compassPoint(view.pos.azimuth)}, ${degrees(view.pos.altitude)} över horisonten` : "Solen är nere"}>
      <circle r={DIAL} fill={isUp ? "#fffdf8" : "#e9e6e0"} fillOpacity={0.92} stroke="#6b655c" strokeWidth={1} />
      {[30, 60].map((alt) => <circle key={alt} r={DIAL * (1 - alt / 90)} fill="none" stroke="#6b655c" strokeOpacity={0.25} strokeWidth={0.7} />)}
      {view.aspects.map((a) => <path key={a.bearing} d={arc(a)} fill="none" stroke="#3b82c4" strokeWidth={5} strokeLinecap="round" />)}
      {view.seasons.map((s) => <path key={s.key} d={course(s.sun)} fill="none" stroke="#6b655c" strokeOpacity={0.45} strokeWidth={1} strokeDasharray="3 2.5" />)}
      <path d={course(view.day)} fill="none" stroke="#c2410c" strokeWidth={2} />
      {hours.map((h) => {
        const p = view.day.track[h * 60] as SunPos, c = at(p.azimuth, p.altitude);
        // The number stands on the side of the course towards the rim, where there is room.
        const out = at(p.azimuth, p.altitude, DIAL * (1 - p.altitude / 90) + 9);
        return <g key={h}>
          <circle cx={c.x} cy={c.y} r={1.9} fill="#c2410c" />
          <text x={out.x} y={out.y + 3} textAnchor="middle" fontSize={9.5} fill="#7c2d12" stroke="#fffdf8" strokeWidth={2.4} paintOrder="stroke" style={{ fontWeight: 700 }}>{h}</text>
        </g>;
      })}
      {(["N", "O", "S", "V"] as const).map((letter, i) => {
        const p = at(i * 90, 0, DIAL + 13);
        return <text key={letter} x={p.x} y={p.y + 4} textAnchor="middle" fontSize={letter === "N" ? 13 : 10.5} fill="#1d1b18" stroke="#f4f1ec" strokeWidth={3} paintOrder="stroke"
          style={{ fontWeight: letter === "N" ? 800 : 600 }}>{letter}</text>;
      })}
      {isUp && <>
        <line x1={0} y1={0} x2={now.x} y2={now.y} stroke="#e8a100" strokeWidth={1} strokeDasharray="2 2" />
        <circle cx={now.x} cy={now.y} r={7} fill="#ffc21a" stroke="#b45309" strokeWidth={1.4} />
      </>}
      <circle r={1.6} fill="#6b655c" />
    </svg>
    <p className="text-center text-xs text-gray-500 font-normal leading-tight">Himlen uppifrån, vänd som ritningen: kanten är horisonten, mitten rakt upp. Blått: åt vilka håll fönstren vetter. Streckat: årets fyra vändpunkter.</p>
  </div>;
}
