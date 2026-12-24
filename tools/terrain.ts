// What the land takes of a radio signal, over real heights: for the simulated mesh (`src/sim/`).
// A usual model, not a survey: free space or the plane earth, and the hills between as Bullington
// makes one edge of them (ITU-R P.526-15, 4.5.1).
import { kmToPoint, type Place } from '../src/domain/geo.ts';

/** The land's height at a place, m; the sea is 0. */
export type Heights = (place: Place) => number;

export interface Antenna extends Place {
  /** Over the ground, m. */
  mast: number;
  /** Lost to houses and trees round it, dB. */
  clutter: number;
}

/** Between the heights looked at along a path, km. */
const STEP_KM = 0.3;
/** Twice the earth's radius, a third larger as the air bends radio, in the units of the bulge. */
const BULGE = 17;

/** Between two antennas, dB. */
export function lossOver(heights: Heights, a: Antenna, b: Antenna, mhz: number): number {
  const km = Math.max(kmToPoint(a, [b.lon, b.lat]), 0.05);
  const from = heights(a) + a.mast;
  const to = heights(b) + b.mast;
  const steps = Math.max(2, Math.ceil(km / STEP_KM));
  const wave = 300 / mhz;
  const direct = (to - from) / km;
  let ground = 0;
  let up = -Infinity;
  let down = -Infinity;
  let edge = -Infinity;
  for (let i = 1; i < steps; i++) {
    const part = i / steps;
    const near = km * part;
    const far = km - near;
    const land = heights({
      lat: a.lat + (b.lat - a.lat) * part,
      lon: a.lon + (b.lon - a.lon) * part,
    });
    ground += land / (steps - 1);
    const height = land + (near * far) / BULGE;
    up = Math.max(up, (height - from) / near);
    down = Math.max(down, (height - to) / far);
    edge = Math.max(edge, overEdge(height - (from + direct * near), near, far, wave));
  }
  if (up >= direct) {
    const near = Math.min(Math.max((to - from + down * km) / (up + down), 0.01), km - 0.01);
    edge = overEdge(up * near - direct * near, near, km - near, wave);
  }
  const bent = lossOfEdge(edge);
  const diffraction = bent + (1 - Math.exp(-bent / 6)) * (10 + 0.02 * km);
  // How high each stands over the land between, but never lower than its mast.
  const a1 = Math.max(a.mast, from - ground);
  const b1 = Math.max(b.mast, to - ground);
  const freeSpace = 32.44 + 20 * Math.log10(mhz) + 20 * Math.log10(km);
  const planeEarth = 120 + 40 * Math.log10(km) - 20 * Math.log10(a1 * b1);
  return Math.max(freeSpace, planeEarth) + diffraction + a.clutter + b.clutter;
}

/** How far an edge stands into the path, without a unit: `over` in m, the distances in km. */
const overEdge = (over: number, near: number, far: number, wave: number): number =>
  over * Math.sqrt((0.002 * (near + far)) / (wave * near * far));

/** The loss over one sharp edge, dB (P.526, equation 31). */
const lossOfEdge = (v: number): number =>
  v > -0.78 ? 6.9 + 20 * Math.log10(Math.hypot(v - 0.1, 1) + v - 0.1) : 0;
