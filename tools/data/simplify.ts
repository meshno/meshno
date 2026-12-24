// Leaves as few of the points of arcs as it can. What is left is never further than the arc's
// tolerance from any point that was taken out, and no arc comes to cross another or itself.
import type { Arc } from './arcs.ts';
import { cellsOf, push } from './grid.ts';
import { Locator, meetings } from './overlay.ts';
import { distance, keyOf, METRES, narrowing, type Edge, type Point } from './planar.ts';

/** A part of an arc that has become one straight line: the numbers of its end points. */
interface Line extends Edge {
  arc: number;
  from: number;
  to: number;
}

/** Tolerances are in metres. */
export function simplify(arcs: Arc[], toleranceOf: (arc: Arc) => number): Arc[] {
  const tolerances = arcs.map((arc) => arc.points.map(() => toleranceOf(arc)));
  const widest = Math.max(...arcs.map(toleranceOf));
  const kept = arcs.map(() => [0]);
  let changed = new Set(arcs.keys());
  while (changed.size > 0) {
    for (const i of changed) kept[i] = straighten(arcs[i]?.points ?? [], tolerances[i] ?? []);
    changed = new Set();
    const lines = linesOf(arcs, kept);
    const crossing = conflicts(lines);
    const wrong = crossing.size > 0 ? crossing : misplaced(lines, widest);
    // Where lines get in each other's way, they are drawn closer to what they were.
    for (const { arc, from, to } of wrong) {
      if (to - from < 2) continue;
      const list = tolerances[arc] ?? [];
      for (let i = from; i <= to; i++) list[i] = (list[i] ?? 0) / 2;
      changed.add(arc);
    }
    if (wrong.size > 0 && changed.size === 0) throw new Error('the arcs cross as they are');
  }
  return arcs.map((arc, i) => ({
    ...arc,
    points: (kept[i] ?? []).flatMap((at) => arc.points.slice(at, at + 1)),
  }));
}

/** The fewest points, by number, that keep every other within its tolerance of the line past it. */
function straighten(points: Point[], tolerances: number[]): number[] {
  const last = points.length - 1;
  const lines = points.map(() => Infinity);
  const before = points.map(() => 0);
  lines[0] = 0;
  const isRing = samePlace(points[0], points[last]);
  for (let i = 0; i < last; i++) {
    const count = (lines[i] ?? Infinity) + 1;
    for (const j of reachable(points, tolerances, i)) {
      if (count >= (lines[j] ?? 0) || (isRing && i === 0 && j === last)) continue;
      if (!isNear(points, tolerances, i, j)) continue;
      lines[j] = count;
      before[j] = i;
    }
  }
  const kept = [last];
  for (let at = last; at > 0; kept.push(at)) at = before[at] ?? 0;
  return kept.reverse();
}

/**
 * The points that a line from point `i` may end at. It has to pass each point in between within its
 * tolerance, so the directions it may take are fewer for each.
 */
function* reachable(points: Point[], tolerances: number[], i: number): Generator<number> {
  const from = points[i];
  if (!from) return;
  let ahead: number | null = null;
  let [low, high] = [-Infinity, Infinity];
  for (let j = i + 1; j < points.length; j++) {
    const [x, y] = offset(from, points[j] ?? from);
    const turn: number = ahead === null ? 0 : turned(Math.atan2(y, x) - ahead);
    if (turn >= low && turn <= high) yield j;
    const far = Math.hypot(x, y);
    const tolerance = tolerances[j] ?? 0;
    if (far <= tolerance) continue;
    ahead ??= Math.atan2(y, x);
    const spread = Math.asin(tolerance / far);
    low = Math.max(low, turn - spread);
    high = Math.min(high, turn + spread);
    if (low > high) return;
  }
}

function isNear(points: Point[], tolerances: number[], i: number, j: number): boolean {
  const from = points[i];
  const to = points[j];
  if (!from || !to) return false;
  const [dx, dy] = offset(from, to);
  const length = dx ** 2 + dy ** 2;
  for (let k = i + 1; k < j; k++) {
    const [x, y] = offset(from, points[k] ?? from);
    const along = length === 0 ? 0 : Math.min(1, Math.max(0, (x * dx + y * dy) / length));
    if (Math.hypot(x - along * dx, y - along * dy) > (tolerances[k] ?? 0)) return false;
  }
  return true;
}

/** In metres. */
function offset(from: Point, to: Point): [number, number] {
  return [(to[0] - from[0]) * narrowing(from[1]) * METRES, (to[1] - from[1]) * METRES];
}

const turned = (angle: number): number =>
  angle > Math.PI ? angle - 2 * Math.PI : angle < -Math.PI ? angle + 2 * Math.PI : angle;

const samePlace = (a: Point | undefined, b: Point | undefined): boolean =>
  a !== undefined && b !== undefined && keyOf(a) === keyOf(b);

function linesOf(arcs: Arc[], kept: number[][]): Line[] {
  return arcs.flatMap(({ points, left, right }, arc) =>
    (kept[arc] ?? []).slice(1).flatMap((to, i) => {
      const from = kept[arc]?.[i] ?? 0;
      const a = points[from];
      const b = points[to];
      return a && b ? [{ arc, from, to, a, b, left, right }] : [];
    }),
  );
}

function conflicts(lines: Line[]): Set<Line> {
  const grid = new Map<number, Line[]>();
  for (const line of lines) for (const cell of cellsOf(line.a, line.b)) push(grid, cell, line);
  const found = new Set<Line>();
  for (const here of grid.values()) {
    here.forEach((line, i) => {
      for (const other of here.slice(0, i)) {
        if (inTheWay(line, other)) found.add(line).add(other);
      }
    });
  }
  return found;
}

const SMALL = 1e-4;

/** Lines that have come to be on the wrong side of another, with those that may have passed them. */
function misplaced(lines: Line[], tolerance: number): Set<Line> {
  const locator = new Locator(lines);
  const wrong = lines.filter(({ a, b, left, right }) => {
    const middle = (a[0] + b[0]) / 2 - SMALL;
    const west = b[1] > a[1] ? left : right;
    return a[1] !== b[1] && locator.at(middle, (a[1] + b[1]) / 2) !== west;
  });
  return new Set(
    lines.filter(({ a, b }) => wrong.some((line) => distance(line.a, a, b) <= tolerance)),
  );
}

/** Whether two lines meet other than end to end. */
function inTheWay(line: Line, other: Line): boolean {
  const ends = new Set([keyOf(line.a), keyOf(line.b), keyOf(other.a), keyOf(other.b)]);
  if (ends.size === 2) return true;
  const isEnd = (point: Point): boolean =>
    [line, other].every(({ a, b }) => samePlace(point, a) || samePlace(point, b));
  return meetings(line, other).some((point) => !isEnd(point));
}
