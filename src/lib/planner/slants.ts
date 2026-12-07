/*
 * Slanted walls: the one kind of drawn thing that isn't an axis-aligned rectangle. A slant is a straight run
 * from (x1, y1) to (x2, y2), `t` thick, centred on that line and cut square at both ends. With `window` set it
 * is a window lying in such a wall.
 *
 * Everything else in the planner thinks in rectangles, so this module offers a slant in the forms the rest can
 * use: its four corners for drawing, an exact overlap test against a furniture box, and a staircase of small
 * rectangles covering it for the code that fills, measures or orders rectangles.
 */

import type { PlanData, Rect, Slant } from "@/lib/planner/plan";

export type Pt = { x: number; y: number };

export const slantLength = (s: Pick<Slant, "x1" | "y1" | "x2" | "y2">) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1);

/** The unit vector along the run (u) and the one square to it (n), and the run's length. */
function axes(s: Pick<Slant, "x1" | "y1" | "x2" | "y2">) {
  const len = slantLength(s) || 1, ux = (s.x2 - s.x1) / len, uy = (s.y2 - s.y1) / len;
  return { len, ux, uy, nx: -uy, ny: ux };
}

/**
 * The corners of the stretch of a slant between two distances along it (by default all of it), in order around
 * the outline: start-left, end-left, end-right, start-right. The first and third edges are its two long faces.
 */
export function slantCorners(s: Slant, from = 0, to = slantLength(s)): [Pt, Pt, Pt, Pt] {
  const { ux, uy, nx, ny } = axes(s), h = s.t / 2;
  const at = (along: number, side: number): Pt => ({ x: s.x1 + ux * along + nx * side, y: s.y1 + uy * along + ny * side });
  return [at(from, -h), at(to, -h), at(to, h), at(from, h)];
}

const boxOf = (pts: Pt[]): Rect => {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};
/** The smallest upright box around a slant. */
export const slantBox = (s: Slant): Rect => boxOf(slantCorners(s));

/**
 * Whether a box (a piece of furniture) reaches into a slant. Exact, by the separating-axis test over the box's
 * two directions and the slant's two. `slack` is how far they may sink into each other and still count as
 * standing flush, the same half centimetre as between rectangles.
 */
export function hitsSlant(b: Rect, s: Slant, slack = 0.5): boolean {
  const { len, ux, uy, nx, ny } = axes(s), c = slantCorners(s);
  const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
  if (Math.max(...xs) <= b.x + slack || Math.min(...xs) >= b.x + b.w - slack || Math.max(...ys) <= b.y + slack || Math.min(...ys) >= b.y + b.h - slack) return false;
  // The box's corners in the slant's own frame: distance along the run and distance from its centre line.
  const corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]] as const;
  const along = corners.map(([x, y]) => (x - s.x1) * ux + (y - s.y1) * uy), across = corners.map(([x, y]) => (x - s.x1) * nx + (y - s.y1) * ny);
  return Math.max(...along) > slack && Math.min(...along) < len - slack && Math.max(...across) > -s.t / 2 + slack && Math.min(...across) < s.t / 2 - slack;
}

/**
 * A staircase of upright boxes that together cover a slant, each `step` cm long in the direction the slant
 * mostly runs. Neighbouring boxes share an edge and overlap along it, so the staircase is as closed as the
 * wall is: nothing that fills or walks between rectangles gets through it.
 */
export function slantSteps(s: Slant, step = 8): Rect[] {
  const c = slantCorners(s), flat = Math.abs(s.x2 - s.x1) >= Math.abs(s.y2 - s.y1);
  // Work along `a`, the direction the slant mostly runs in, and take its extent in the other, `b`, slice by slice.
  const pts = c.map((p) => (flat ? { a: p.x, b: p.y } : { a: p.y, b: p.x }));
  const lo = Math.min(...pts.map((p) => p.a)), hi = Math.max(...pts.map((p) => p.a));
  const count = Math.max(1, Math.ceil((hi - lo) / step)), out: Rect[] = [];
  /** Where the outline crosses the line a = v. */
  const crossings = (v: number): number[] => pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length] as { a: number; b: number };
    if ((p.a - v) * (q.a - v) > 0 || p.a === q.a) return [];
    return [p.b + ((v - p.a) / (q.a - p.a)) * (q.b - p.b)];
  });
  for (let k = 0; k < count; k++) {
    const a0 = lo + ((hi - lo) * k) / count, a1 = lo + ((hi - lo) * (k + 1)) / count;
    const bs = [...crossings(a0), ...crossings(a1), ...pts.filter((p) => p.a >= a0 && p.a <= a1).map((p) => p.b)];
    if (!bs.length) continue;
    const b0 = Math.min(...bs), b1 = Math.max(...bs);
    out.push(flat ? { x: a0, y: b0, w: a1 - a0, h: b1 - b0 } : { x: b0, y: a0, w: b1 - b0, h: a1 - a0 });
  }
  return out;
}

/** Every slant of a plan as its staircase, for the code that only knows rectangles. */
export const slantRects = (plan: PlanData, step = 8): Rect[] => (plan.slants ?? []).flatMap((s) => slantSteps(s, step));

/** A point in a slant's own frame: how far along the run it is from the first end, and how far off the centre line. */
export function onSlant(s: Slant, p: Pt): { along: number; off: number } {
  const { ux, uy, nx, ny } = axes(s);
  return { along: (p.x - s.x1) * ux + (p.y - s.y1) * uy, off: (p.x - s.x1) * nx + (p.y - s.y1) * ny };
}

/** The slanted wall (not a window) a point lies on, or within `reach` cm of; the nearest when several are. */
export function slantWallAt(plan: PlanData, p: Pt, reach = 0): Slant | null {
  let best: Slant | null = null, bestOff = Infinity;
  for (const s of plan.slants ?? []) {
    if (s.window) continue;
    const { along, off } = onSlant(s, p), len = slantLength(s);
    if (along < -reach || along > len + reach || Math.abs(off) > s.t / 2 + reach || Math.abs(off) >= bestOff) continue;
    best = s; bestOff = Math.abs(off);
  }
  return best;
}

/**
 * A window dragged from `a` to `b` over a slanted wall, laid into that wall: on its centre line, as thick as
 * it, and no longer than it. Null when the drag covers less than 5 cm of the wall.
 */
export function windowInSlant(wall: Slant, a: Pt, b: Pt): Pick<Slant, "x1" | "y1" | "x2" | "y2" | "t"> | null {
  const { len, ux, uy } = axes(wall);
  const clampTo = (v: number) => Math.min(len, Math.max(0, v));
  const [from, to] = [clampTo(onSlant(wall, a).along), clampTo(onSlant(wall, b).along)].sort((p, q) => p - q) as [number, number];
  if (to - from < 5) return null;
  const round = (v: number) => Math.round(v * 10) / 10;
  return { x1: round(wall.x1 + ux * from), y1: round(wall.y1 + uy * from), x2: round(wall.x1 + ux * to), y2: round(wall.y1 + uy * to), t: wall.t };
}

/**
 * The stretches of a slanted wall that are solid, as distances along it: what is left once every slanted
 * window lying in it is cut out. Without this the 3D view would draw the wall straight through its windows.
 */
export function solidStretches(wall: Slant, all: Slant[]): [number, number][] {
  const len = slantLength(wall), reach = wall.t / 2 + 1;
  const cuts = all.filter((s) => s.window && s.id !== wall.id).flatMap((s): [number, number][] => {
    const a = onSlant(wall, { x: s.x1, y: s.y1 }), b = onSlant(wall, { x: s.x2, y: s.y2 });
    if (Math.abs(a.off) > reach || Math.abs(b.off) > reach) return [];
    const from = Math.max(0, Math.min(a.along, b.along)), to = Math.min(len, Math.max(a.along, b.along));
    return to - from > 0.5 ? [[from, to]] : [];
  }).sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let edge = 0;
  for (const [from, to] of cuts) {
    if (from - edge > 0.5) out.push([edge, from]);
    edge = Math.max(edge, to);
  }
  if (len - edge > 0.5) out.push([edge, len]);
  return out;
}

/** The usual thickness of the walls drawn so far, for a new slanted wall to start from: the median of the outer walls' thinner side. */
export function usualThickness(plan: PlanData): number {
  const ts = [...plan.walls.map((w) => Math.min(w.w, w.h)), ...(plan.slants ?? []).map((s) => s.t)].sort((a, b) => a - b);
  return ts.length ? Math.round(ts[Math.floor(ts.length / 2)] as number) : 15;
}

/**
 * The end point `p` of a slanted wall being drawn from `a`, turned onto the nearest multiple of 15° when
 * `lock` is on (Shift), so that 30°, 45° and 60° walls come out exact.
 */
export function slantEnd(a: Pt, p: Pt, lock: boolean): Pt {
  if (!lock) return p;
  const len = Math.hypot(p.x - a.x, p.y - a.y), step = Math.PI / 12, angle = Math.round(Math.atan2(p.y - a.y, p.x - a.x) / step) * step;
  return { x: Math.round((a.x + len * Math.cos(angle)) * 10) / 10, y: Math.round((a.y + len * Math.sin(angle)) * 10) / 10 };
}

/**
 * Points a slanted wall's end can snap to: the corners of the walls, the middle of their short ends (where a
 * wall of the same thickness meets them centre to centre), and the ends of the other slanted walls.
 */
export function slantSnapPoints(plan: PlanData, skip?: string): Pt[] {
  const pts: Pt[] = [];
  for (const w of plan.walls) {
    pts.push({ x: w.x, y: w.y }, { x: w.x + w.w, y: w.y }, { x: w.x + w.w, y: w.y + w.h }, { x: w.x, y: w.y + w.h });
    if (w.w >= w.h) pts.push({ x: w.x, y: w.y + w.h / 2 }, { x: w.x + w.w, y: w.y + w.h / 2 });
    else pts.push({ x: w.x + w.w / 2, y: w.y }, { x: w.x + w.w / 2, y: w.y + w.h });
  }
  for (const s of plan.slants ?? []) if (s.id !== skip) pts.push({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
  return pts;
}

/** `p`, or the snap point nearest to it when one is within `tol` cm. */
export function snapToPoints(p: Pt, pts: Pt[], tol: number): Pt {
  let best = p, bestD = tol;
  for (const q of pts) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= bestD) { best = q; bestD = d; }
  }
  return best;
}
