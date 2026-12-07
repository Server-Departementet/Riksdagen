import { strict as assert } from "node:assert";
import { test } from "node:test";
import { emptyPlan, sanitizePlan } from "@/lib/planner/plan";
import { aspects, daySun, dayOf, lightPatches, litArea, moment, openings, sunAt, sunSpans } from "@/lib/planner/sun";

const UPPSALA = { lat: 59.86, lon: 17.64 };
const near = (got: number, want: number, slack: number, what: string) => assert.ok(Math.abs(got - want) <= slack, `${what}: got ${got}, want ${want} ± ${slack}`);

await test("the sun over Uppsala rises, sets and peaks when the almanac says", () => {
  // Almanac times for Uppsala (Swedish clock time), to within a few minutes.
  const summer = daySun(dayOf(2026, 6, 21), UPPSALA);
  near(summer.up[0]?.[0] ?? -1, 3 * 60 + 28, 6, "midsummer sunrise");
  near(summer.up[0]?.[1] ?? -1, 22 * 60 + 13, 6, "midsummer sunset");
  near(summer.top, 90 - 59.86 + 23.44, 0.2, "midsummer noon height");
  const winter = daySun(dayOf(2026, 12, 21), UPPSALA);
  near(winter.up[0]?.[0] ?? -1, 8 * 60 + 47, 6, "midwinter sunrise");
  near(winter.up[0]?.[1] ?? -1, 14 * 60 + 47, 6, "midwinter sunset");
  near(winter.top, 90 - 59.86 - 23.44, 0.2, "midwinter noon height");
  const spring = daySun(dayOf(2026, 3, 20), UPPSALA);
  near(spring.top, 90 - 59.86, 0.3, "equinox noon height");
  near((spring.up[0]?.[1] ?? 0) - (spring.up[0]?.[0] ?? 0), 12 * 60 + 10, 12, "equinox day length");
});

await test("the sun is in the south at noon, east in the morning and west in the evening", () => {
  const day = dayOf(2026, 6, 21), track = daySun(day, UPPSALA);
  near(track.track[track.noon]?.azimuth ?? 0, 180, 1, "bearing at its highest");
  assert.ok((sunAt(moment(day, 7 * 60), UPPSALA).azimuth) < 110, "morning sun is in the east");
  assert.ok((sunAt(moment(day, 19 * 60), UPPSALA).azimuth) > 260, "evening sun is in the west");
});

await test("midnight sun and polar night in Kiruna", () => {
  const kiruna = { lat: 67.86, lon: 20.23 };
  assert.deepEqual(daySun(dayOf(2026, 6, 21), kiruna).up, [[0, 1440]]);
  assert.deepEqual(daySun(dayOf(2026, 12, 21), kiruna).up, []);
});

// A 4 × 4 m room with 20 cm walls and one 100 cm window in the middle of the wall at the bottom of the drawing.
const room = (bearing: number) => sanitizePlan({
  ...emptyPlan(), bearing,
  walls: [
    { id: "a", x: -20, y: -20, w: 440, h: 20 }, { id: "b", x: -20, y: 0, w: 20, h: 400 }, { id: "c", x: 400, y: 0, w: 20, h: 400 },
    { id: "d", x: -20, y: 400, w: 170, h: 20 }, { id: "e", x: 250, y: 400, w: 170, h: 20 },
  ],
  windows: [{ id: "f", x: 150, y: 400, w: 100, h: 20, sill: 90, head: 210 }],
});

await test("a window looks the way the plan's bearing says", () => {
  // Up on the drawing is north, so the window at the bottom looks south.
  near(openings(room(0))[0]?.bearing ?? -1, 180, 0.01, "window at the bottom, north up");
  near(openings(room(90))[0]?.bearing ?? -1, 270, 0.01, "window at the bottom, east up");
});

await test("sun straight in through a window lights the floor between where sill and head throw their shadows", () => {
  const plan = room(0);
  // Sun due south, 45° up: light lands from 90 cm in to 210 − 20 (the wall's thickness) cm in, 100 cm wide.
  const patches = lightPatches(plan, { azimuth: 180, altitude: 45 });
  const ys = patches.flat().map((p) => p.y), xs = patches.flat().map((p) => p.x);
  near(Math.max(...ys), 400 - 90, 0.01, "nearest edge");
  near(Math.min(...ys), 400 - 190, 0.01, "farthest edge");
  near(Math.min(...xs), 150, 0.3, "left edge"); near(Math.max(...xs), 250, 0.3, "right edge");
  near(litArea(patches), 1.0, 0.02, "lit area");
  // From the north nothing comes in. A lower sun is stopped by the far wall instead of running on for ever,
  // and a sun so low that even the sill's shadow reaches that wall lights no floor at all.
  assert.equal(lightPatches(plan, { azimuth: 0, altitude: 45 }).length, 0);
  const low = lightPatches(plan, { azimuth: 180, altitude: 20 });
  near(Math.min(...low.flat().map((p) => p.y)), 0, 0.01, "low sun stops at the far wall");
  assert.equal(lightPatches(plan, { azimuth: 180, altitude: 5 }).length, 0);
  // From the side the wall's thickness narrows the beam: at 45° off, 20 cm of the 100 are shaded.
  const side = lightPatches(plan, { azimuth: 135, altitude: 45 });
  // The beam is 80 cm wide along the wall and runs from 90 to 210 − 20·√2 cm along its slanting course, which covers √½ of that in depth.
  near(litArea(side), (80 * (210 - 20 * Math.SQRT2 - 90) * Math.SQRT1_2) / 10_000, 0.03, "beam from the side");
  assert.ok(side.flat().every((p) => p.x < 251), "light from the south-east falls to the west of the window");
});

await test("a south window has sun in the middle of the day and a north one only at midsummer's ends", () => {
  const summer = daySun(dayOf(2026, 6, 21), UPPSALA), winter = daySun(dayOf(2026, 12, 21), UPPSALA);
  const south = aspects(room(0))[0], north = aspects(room(180))[0];
  assert.ok(south && north);
  const s = sunSpans(south, summer);
  assert.equal(s.length, 1);
  assert.ok((s[0]?.[0] ?? 0) < 9 * 60 && (s[0]?.[1] ?? 0) > 17 * 60, "south window, midsummer");
  assert.equal(sunSpans(north, summer).length, 2, "north window gets early morning and late evening sun at midsummer");
  assert.equal(sunSpans(north, winter).length, 0, "and none at midwinter");
});
