/*
 * Where the sun stands, and what of it reaches into a flat.
 *
 * The first half is astronomy: the sun's compass bearing and height over the horizon for a place and a moment,
 * after NOAA's solar calculator (good to a fraction of a degree, which is far finer than a floor plan's bearing).
 * The second half is the plan: which windows the sun shines on, and where on the floor the light lands.
 *
 * What is left out is everything outside the flat: houses and trees across the street, balconies above, the
 * floor the flat is on. The light shown is what an open sky would give.
 */

import type { Place, PlanData, Rect } from "@/lib/planner/plan";
import { outsideOf, turn } from "@/lib/planner/compass";
import { bounds, floorOutline } from "@/lib/planner/geometry";
import { slantBox, slantCorners, slantLength } from "@/lib/planner/slants";

const RAD = Math.PI / 180;
const sin = (deg: number) => Math.sin(deg * RAD), cos = (deg: number) => Math.cos(deg * RAD), tan = (deg: number) => Math.tan(deg * RAD);

/** Where a flat is taken to lie. North to south the sun's height differs by twelve degrees within Sweden; east to west the clock by fifty minutes. */
export const PLACES: readonly (Place & { name: string })[] = [
  { name: "Kiruna", lat: 67.86, lon: 20.23 },
  { name: "Luleå", lat: 65.58, lon: 22.15 },
  { name: "Umeå", lat: 63.83, lon: 20.26 },
  { name: "Östersund", lat: 63.18, lon: 14.64 },
  { name: "Sundsvall", lat: 62.39, lon: 17.31 },
  { name: "Gävle", lat: 60.67, lon: 17.14 },
  { name: "Uppsala", lat: 59.86, lon: 17.64 },
  { name: "Västerås", lat: 59.61, lon: 16.55 },
  { name: "Stockholm", lat: 59.33, lon: 18.07 },
  { name: "Örebro", lat: 59.27, lon: 15.21 },
  { name: "Karlstad", lat: 59.38, lon: 13.5 },
  { name: "Linköping", lat: 58.41, lon: 15.62 },
  { name: "Göteborg", lat: 57.71, lon: 11.97 },
  { name: "Jönköping", lat: 57.78, lon: 14.16 },
  { name: "Visby", lat: 57.64, lon: 18.3 },
  { name: "Växjö", lat: 56.88, lon: 14.81 },
  { name: "Lund", lat: 55.7, lon: 13.19 },
  { name: "Malmö", lat: 55.6, lon: 13.0 },
];
export const DEFAULT_PLACE: Place & { name: string } = PLACES.find((p) => p.name === "Uppsala") as Place & { name: string };
/** The listed place nearest to a pair of coordinates. */
export const placeOf = (place: Place | undefined) => (place
  ? PLACES.reduce((best, p) => (Math.hypot(p.lat - place.lat, (p.lon - place.lon) / 2) < Math.hypot(best.lat - place.lat, (best.lon - place.lon) / 2) ? p : best))
  : DEFAULT_PLACE);

/** The sun's bearing in degrees clockwise from north, and its height in degrees over the horizon (negative: below it). */
export type SunPos = { azimuth: number; altitude: number };

export function sunAt(when: Date | number, place: Place): SunPos {
  const ms = typeof when === "number" ? when : when.getTime();
  const century = (ms / 86_400_000 + 2_440_587.5 - 2_451_545) / 36_525;
  const meanLong = turn(280.46646 + century * (36_000.76983 + century * 0.0003032));
  const anomaly = 357.52911 + century * (35_999.05029 - 0.0001537 * century);
  const ecc = 0.016708634 - century * (0.000042037 + 0.0000001267 * century);
  const centre = sin(anomaly) * (1.914602 - century * (0.004817 + 0.000014 * century))
    + sin(2 * anomaly) * (0.019993 - 0.000101 * century) + sin(3 * anomaly) * 0.000289;
  const node = 125.04 - 1934.136 * century;
  const apparent = meanLong + centre - 0.00569 - 0.00478 * sin(node);
  const tilt = 23 + (26 + (21.448 - century * (46.815 + century * (0.00059 - century * 0.001813))) / 60) / 60 + 0.00256 * cos(node);
  const decl = Math.asin(sin(tilt) * sin(apparent)) / RAD;
  const y = tan(tilt / 2) ** 2;
  // How far the true sun runs ahead of the clock's even sun, in minutes.
  const equation = (4 / RAD) * (y * sin(2 * meanLong) - 2 * ecc * sin(anomaly) + 4 * ecc * y * sin(anomaly) * cos(2 * meanLong)
    - 0.5 * y * y * sin(4 * meanLong) - 1.25 * ecc * ecc * sin(2 * anomaly));
  const utcMinutes = (((ms / 60_000) % 1440) + 1440) % 1440;
  const hourAngle = ((((utcMinutes + equation + 4 * place.lon) % 1440) + 1440) % 1440) / 4 - 180;
  const altitude = Math.asin(Math.max(-1, Math.min(1, sin(place.lat) * sin(decl) + cos(place.lat) * cos(decl) * cos(hourAngle)))) / RAD;
  const azimuth = turn(Math.atan2(sin(hourAngle), cos(hourAngle) * sin(place.lat) - tan(decl) * cos(place.lat)) / RAD + 180);
  return { azimuth, altitude };
}

/* Swedish clock time: every place offered lies in Sweden. */
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Stockholm", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
/** Minutes that Swedish clocks run ahead of UTC at a moment: 60 in winter, 120 in summer. */
function aheadOfUtc(ms: number): number {
  const part: Record<string, number> = {};
  for (const p of clock.formatToParts(new Date(ms))) if (p.type !== "literal") part[p.type] = Number(p.value);
  return Math.round((Date.UTC(part.year ?? 0, (part.month ?? 1) - 1, part.day ?? 1, part.hour ?? 0, part.minute ?? 0) - Math.floor(ms / 60_000) * 60_000) / 60_000);
}

/** A day of a year: 1 is the first of January. */
export type Day = { year: number; day: number };
export const daysIn = (year: number) => ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365);
export const dayOf = (year: number, month: number, date: number): Day => ({ year, day: Math.round((Date.UTC(year, month - 1, date) - Date.UTC(year, 0, 1)) / 86_400_000) + 1 });
export const dateOf = ({ year, day }: Day) => { const d = new Date(Date.UTC(year, 0, day)); return { month: d.getUTCMonth() + 1, date: d.getUTCDate() }; };
/** Today by the Swedish calendar. */
export function todayDay(now: Date = new Date()): Day {
  const part: Record<string, number> = {};
  for (const p of clock.formatToParts(now)) if (p.type !== "literal") part[p.type] = Number(p.value);
  return dayOf(part.year ?? 2000, part.month ?? 1, part.date ?? part.day ?? 1);
}
/** The minute of the day it is now by Swedish clocks. */
export function nowMinute(now: Date = new Date()): number {
  const part: Record<string, number> = {};
  for (const p of clock.formatToParts(now)) if (p.type !== "literal") part[p.type] = Number(p.value);
  return (part.hour ?? 12) * 60 + (part.minute ?? 0);
}

/** The moment a Swedish clock shows `minute` minutes past midnight on a day. The whole day keeps the offset it has at noon, so the night the clocks change is an hour out for an hour. */
export function moment({ year, day }: Day, minute: number): number {
  const midnight = Date.UTC(year, 0, day);
  return midnight + (minute - aheadOfUtc(midnight + 12 * 3_600_000)) * 60_000;
}

/** The four days the year turns on, with the names Swedes know them by. */
export const SEASONS = [
  { key: "spring", name: "Vårdagjämning", month: 3, date: 20 },
  { key: "summer", name: "Midsommar", month: 6, date: 21 },
  { key: "autumn", name: "Höstdagjämning", month: 9, date: 23 },
  { key: "winter", name: "Midvinter", month: 12, date: 21 },
] as const;

/** Stretches of a day, in minutes past midnight by the clock. An end of 1440 is midnight. */
export type Span = [from: number, to: number];

/** The stretches of the day's 1440 minutes for which `test` holds. */
function spans(test: (minute: number) => boolean): Span[] {
  const out: Span[] = [];
  let from = -1;
  for (let m = 0; m <= 1440; m++) {
    const on = m < 1440 && test(m);
    if (on && from < 0) from = m;
    if (!on && from >= 0) { out.push([from, m]); from = -1; }
  }
  return out;
}

/** The sun counts as up when its upper rim shows: its middle is then 0.83° under the true horizon, lifted by the air. */
const RISEN = -0.833;

export type DaySun = {
  /** The sun's position for each minute of the day */
  track: SunPos[];
  /** When it is up. Empty in the polar night; one span from 0 to 1440 under the midnight sun. */
  up: Span[];
  /** The minute it stands highest, and how high */
  noon: number; top: number;
};

export function daySun(day: Day, place: Place): DaySun {
  const start = moment(day, 0);
  const track = Array.from({ length: 1440 }, (_, m) => sunAt(start + m * 60_000, place));
  let noon = 0;
  for (let m = 1; m < 1440; m++) if ((track[m] as SunPos).altitude > (track[noon] as SunPos).altitude) noon = m;
  return { track, up: spans((m) => (track[m] as SunPos).altitude > RISEN), noon, top: (track[noon] as SunPos).altitude };
}

/* ---------- The plan ---------- */

type Pt = { x: number; y: number };

/** A window as the sun meets it. */
export type Opening = {
  id: string;
  /** The two ends of the opening on the wall's indoor face */
  a: Pt; b: Pt;
  /** Unit vector pointing outdoors, square to the wall */
  n: Pt;
  /** How thick the wall is that the light has to pass */
  depth: number;
  sill: number; head: number;
  /** The compass bearing the window looks along */
  bearing: number;
  /** What the opening occupies on the plan, to tell its own wall from the others */
  box: Rect;
};

/** Every window whose outdoor side can be told, upright and slanted. Empty when the plan has no bearing. */
export function openings(plan: PlanData): Opening[] {
  const bearing = plan.bearing;
  if (bearing === undefined) return [];
  // Up on the plan is towards smaller y, and bearings turn clockwise from it.
  const looks = (n: Pt) => turn(bearing + Math.atan2(n.x, -n.y) / RAD);
  const out: Opening[] = [];
  for (const w of plan.windows) {
    const side = outsideOf(w, plan);
    if (!side) continue;
    const n = side === "up" ? { x: 0, y: -1 } : side === "down" ? { x: 0, y: 1 } : side === "left" ? { x: -1, y: 0 } : { x: 1, y: 0 };
    const level = side === "up" || side === "down";
    // The indoor face is the edge away from the outdoor side.
    const a = level ? { x: w.x, y: side === "up" ? w.y + w.h : w.y } : { x: side === "left" ? w.x + w.w : w.x, y: w.y };
    const b = level ? { x: w.x + w.w, y: a.y } : { x: a.x, y: w.y + w.h };
    out.push({ id: w.id, a, b, n, depth: level ? w.h : w.w, sill: w.sill, head: w.head, bearing: looks(n), box: w });
  }
  const box = bounds([...plan.walls, ...(plan.slants ?? []).map(slantBox)]);
  for (const s of plan.slants ?? []) {
    if (!s.window || !box) continue;
    const len = slantLength(s) || 1, mx = (s.x1 + s.x2) / 2, my = (s.y1 + s.y2) / 2;
    // As for the compass: a slanted wall is an outer wall, so outdoors is away from the middle of the flat.
    let n = { x: -(s.y2 - s.y1) / len, y: (s.x2 - s.x1) / len };
    if (n.x * (mx - (box.x + box.w / 2)) + n.y * (my - (box.y + box.h / 2)) < 0) n = { x: -n.x, y: -n.y };
    const inX = -n.x * s.t / 2, inY = -n.y * s.t / 2;
    out.push({
      id: s.id, a: { x: s.x1 + inX, y: s.y1 + inY }, b: { x: s.x2 + inX, y: s.y2 + inY }, n, depth: s.t,
      sill: s.window.sill, head: s.window.head, bearing: looks(n), box: slantBox(s),
    });
  }
  return out;
}

/** The angle between where the sun stands and where a window looks, from 0 (straight in) to 180. */
const offAxis = (azimuth: number, bearing: number) => Math.abs(((azimuth - bearing + 540) % 360) - 180);

/**
 * Whether the sun shines in through a window: it is up, on the window's side of the house, and not so far to
 * the side that the wall's own thickness shades the whole opening.
 */
export function shinesIn(o: Opening, sun: SunPos): boolean {
  if (sun.altitude <= 0) return false;
  const off = offAxis(sun.azimuth, o.bearing);
  return off < 89 && o.depth * tan(off) < Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y);
}

/** Windows that look the same way, taken together. */
export type Aspect = { bearing: number; openings: Opening[] };

/** The plan's windows grouped by the way they look, clockwise from north. Windows within a few degrees of each other are one group. */
export function aspects(plan: PlanData): Aspect[] {
  const groups: Aspect[] = [];
  for (const o of openings(plan)) {
    const same = groups.find((g) => offAxis(g.bearing, o.bearing) < 3);
    if (same) same.openings.push(o);
    else groups.push({ bearing: o.bearing, openings: [o] });
  }
  return groups.sort((p, q) => p.bearing - q.bearing);
}

/** When during a day the sun shines in through any window of a group. */
export const sunSpans = (aspect: Aspect, day: DaySun): Span[] => spans((m) => aspect.openings.some((o) => shinesIn(o, day.track[m] as SunPos)));

/** Where a ray from `p` along the unit vector `d` enters a box, as a distance; Infinity when it misses or starts inside. */
function entersBox(p: Pt, d: Pt, r: Rect): number {
  let near = -Infinity, far = Infinity;
  for (const [at, dir, lo, hi] of [[p.x, d.x, r.x, r.x + r.w], [p.y, d.y, r.y, r.y + r.h]] as const) {
    if (Math.abs(dir) < 1e-9) { if (at <= lo || at >= hi) return Infinity; continue; }
    const t1 = (lo - at) / dir, t2 = (hi - at) / dir;
    near = Math.max(near, Math.min(t1, t2));
    far = Math.min(far, Math.max(t1, t2));
  }
  return near < far && far > 0.5 && near >= -0.5 ? Math.max(0, near) : Infinity;
}

/** Where a ray from `p` along `d` goes into and comes out of a shape with straight sides and no dents, given by its corners in order. Null when it misses. */
function throughShape(p: Pt, d: Pt, corners: Pt[]): [near: number, far: number] | null {
  let near = -Infinity, far = Infinity;
  // Which way round the corners go decides which side of an edge is inside.
  let area = 0;
  corners.forEach((c, i) => { const e = corners[(i + 1) % corners.length] as Pt; area += c.x * e.y - e.x * c.y; });
  const wind = area >= 0 ? 1 : -1;
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i] as Pt, e = corners[(i + 1) % corners.length] as Pt;
    // Outward normal of the edge, and how far the ray's start lies outside it.
    const nx = wind * (e.y - c.y), ny = -wind * (e.x - c.x);
    const out = (p.x - c.x) * nx + (p.y - c.y) * ny, rate = d.x * nx + d.y * ny;
    if (Math.abs(rate) < 1e-9) { if (out >= 0) return null; continue; }
    const t = -out / rate;
    if (rate < 0) near = Math.max(near, t);
    else far = Math.min(far, t);
  }
  return near < far ? [near, far] : null;
}

/** Where such a ray enters the shape, as a distance; Infinity when it misses or starts inside. */
function entersShape(p: Pt, d: Pt, corners: Pt[]): number {
  const hit = throughShape(p, d, corners);
  return hit && hit[1] > 0.5 && hit[0] >= -0.5 ? Math.max(0, hit[0]) : Infinity;
}

/** How wide the strips are that the light is worked out in, cm. */
const STRIP = 3;

/**
 * The patches of floor the sun lights through the windows, as outlines on the plan.
 *
 * Each window is cut into narrow strips. A ray that lands on the floor a distance r in from the wall's indoor
 * face came through that face at the height r·tan(sun's height), and through the outdoor face a wall's thickness
 * earlier and so a little higher; both heights have to lie between sill and head, and sideways the ray has to
 * pass both faces within the opening. That gives each strip one stretch of lit floor, which ends early at the
 * first wall in its way, or where the flat ends. Furniture and fittings cast no shadow here: the light is where the sun reaches the
 * floor in the empty room.
 */
export function lightPatches(plan: PlanData, sun: SunPos): Pt[][] {
  const bearing = plan.bearing;
  if (bearing === undefined || sun.altitude < 0.5) return [];
  const onPlan = (sun.azimuth - bearing) * RAD;
  const toSun = { x: Math.sin(onPlan), y: -Math.cos(onPlan) }, d = { x: -toSun.x, y: -toSun.y };
  const rise = tan(sun.altitude);
  const slanted = (plan.slants ?? []).filter((s) => !s.window).map((s) => slantCorners(s));
  // Light that finds a way out again, through the front door's opening, ends where the flat does.
  const flat = floorOutline(plan);
  const patches: Pt[][] = [];
  for (const o of openings(plan)) {
    const facing = toSun.x * o.n.x + toSun.y * o.n.y;
    if (facing < 0.02) continue;
    const width = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y);
    if (width < 1) continue;
    const u = { x: (o.b.x - o.a.x) / width, y: (o.b.y - o.a.y) / width };
    // Through the wall the ray travels this far along the floor, and drifts this far along the wall.
    const through = o.depth / facing, drift = (toSun.x * u.x + toSun.y * u.y) * through;
    const from = o.sill / rise, to = o.head / rise - through;
    if (to <= from) continue;
    // The wall a window is drawn over is its own: light comes through it, whatever the drawing says.
    const walls = plan.walls.filter((w) => !(Math.min(w.x + w.w, o.box.x + o.box.w) - Math.max(w.x, o.box.x) > 1 && Math.min(w.y + w.h, o.box.y + o.box.h) - Math.max(w.y, o.box.y) > 1));
    const count = Math.max(1, Math.round(width / STRIP)), step = width / count;
    const at = (along: number, r: number) => ({ x: o.a.x + u.x * along + d.x * r, y: o.a.y + u.y * along + d.y * r });
    // Lit strips that lie side by side become one shape: its near edge straight, its far edge stepped where walls cut in.
    let far: Pt[] = [], start = 0;
    const close = (end: number) => {
      if (far.length) patches.push([at(start, from), at(end, from), ...far.reverse()]);
      far = [];
    };
    for (let i = 0; i < count; i++) {
      const along = (i + 0.5) * step;
      let stop = 0;
      // Seen from indoors, the ray came through the outdoor face this far along the opening.
      if (along + drift >= 0 && along + drift <= width) {
        const p = at(along, 0);
        stop = to;
        for (const w of walls) stop = Math.min(stop, entersBox(p, d, w));
        for (const c of slanted) stop = Math.min(stop, entersShape(p, d, c));
        if (flat.length) stop = Math.min(stop, throughShape(p, d, flat)?.[1] ?? 0);
      }
      if (stop <= from) { close(i * step); continue; }
      if (!far.length) start = i * step;
      far.push(at(i * step, stop), at((i + 1) * step, stop));
    }
    close(width);
  }
  return patches;
}

/** The lit floor in square metres, from the patches above. */
export function litArea(patches: Pt[][]): number {
  let sum = 0;
  for (const q of patches) {
    let twice = 0;
    q.forEach((c, i) => { const e = q[(i + 1) % q.length] as Pt; twice += c.x * e.y - e.x * c.y; });
    sum += Math.abs(twice) / 2;
  }
  return sum / 10_000;
}

/** A unit vector on the plan pointing at the sun's bearing. */
export function sunOnPlan(azimuth: number, bearing: number): Pt {
  const a = (azimuth - bearing) * RAD;
  return { x: Math.sin(a), y: -Math.cos(a) };
}

/** Minutes past midnight as a clock shows them. */
export const clockText = (minute: number) => {
  const m = Math.round(minute) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
/** A stretch of the day as "14:05–21:40"; a stretch that runs to midnight ends at 24:00. */
export const spanText = ([from, to]: Span) => `${clockText(from)}–${to >= 1440 ? "24:00" : clockText(to)}`;
export const spanMinutes = (list: Span[]) => list.reduce((sum, [from, to]) => sum + to - from, 0);
export const durationText = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`);
