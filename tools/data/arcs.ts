// Edges joined to arcs: each runs between two places where more than two edges meet, or is a ring.
// Neighbours share the arc between them, so that it stays shared when it is made simpler (CTRY-73).
import { push } from './grid.ts';
import { cross, keyOf, ringArea, type Edge, type Point } from './planar.ts';

export interface Arc {
  points: Point[];
  left: string;
  right: string;
}

/** As in the data files: the arcs of each ring, `~i` for one that runs the other way. */
export type ArcShape = number[][][];

export function arcsOf(edges: Edge[]): Arc[] {
  const ways = waysFrom(edges);
  const used = new Set<Edge>();
  const arcs: Arc[] = [];
  const isNode = (point: Point): boolean => {
    const here = ways.get(keyOf(point)) ?? [];
    const [e, f] = here;
    return here.length !== 2 || !e || !f || e.left !== f.right || e.right !== f.left;
  };
  const walk = (way: Way): void => {
    if (used.has(way.edge)) return;
    const points = [way.from];
    for (let next: Way | undefined = way; next;) {
      used.add(next.edge);
      const { to }: Way = next;
      points.push(to);
      if (isNode(to)) break;
      next = ways.get(keyOf(to))?.find(({ edge }) => !used.has(edge));
    }
    arcs.push({ points, left: way.left, right: way.right });
  };
  const all = [...ways.values()].flat().sort(byPlace);
  for (const way of all) if (isNode(way.from)) walk(way);
  for (const way of all) walk(way);
  return arcs;
}

/** An edge as it is gone along. */
interface Way {
  edge: Edge;
  from: Point;
  to: Point;
  left: string;
  right: string;
}

function waysFrom(edges: Edge[]): Map<number, Way[]> {
  const ways = new Map<number, Way[]>();
  for (const edge of edges) {
    const { a, b, left, right } = edge;
    push(ways, keyOf(a), { edge, from: a, to: b, left, right });
    push(ways, keyOf(b), { edge, from: b, to: a, left: right, right: left });
  }
  return ways;
}

/** So that the same edges give the same arcs, whatever their order. */
const byPlace = (v: Way, w: Way): number =>
  v.from[0] - w.from[0] || v.from[1] - w.from[1] || v.to[0] - w.to[0] || v.to[1] - w.to[1];

interface Piece {
  index: number;
  points: Point[];
}

/** The area of `faces`, from the arcs that have it on one side only. */
export function shapeOf(arcs: Arc[], has: (face: string) => boolean): ArcShape {
  const pieces = new Map<number, Piece[]>();
  arcs.forEach(({ points, left, right }, i) => {
    if (has(left) === has(right)) return;
    const piece = has(left) ? { index: i, points } : { index: ~i, points: points.toReversed() };
    const [first] = piece.points;
    if (first) push(pieces, keyOf(first), piece);
  });
  const rings: Piece[][] = [];
  for (const starts of pieces.values()) {
    for (let start = starts.pop(); start; start = starts.pop()) rings.push(ringFrom(start, pieces));
  }
  return group(rings);
}

function ringFrom(start: Piece, pieces: Map<number, Piece[]>): Piece[] {
  const ring = [start];
  const home = start.points[0];
  for (let last = start; ;) {
    const end = last.points.at(-1);
    if (!home || !end) throw new Error('an arc without points');
    if (keyOf(end) === keyOf(home)) return ring;
    const next = takeLeftmost(last, pieces.get(keyOf(end)) ?? []);
    if (!next) throw new Error(`a ring is open at ${end.join()}`);
    ring.push(next);
    last = next;
  }
}

/** Where rings touch, the sharpest turn to the left keeps them apart. */
function takeLeftmost({ points }: Piece, choices: Piece[]): Piece | undefined {
  const [before, at] = points.slice(-2);
  if (!before || !at) return undefined;
  const turn = ({ points: [, to] }: Piece): number => {
    if (!to) return -Infinity;
    const ahead = (at[0] - before[0]) * (to[0] - at[0]) + (at[1] - before[1]) * (to[1] - at[1]);
    return Math.atan2(cross(before, at, to), ahead);
  };
  choices.sort((p, q) => turn(p) - turn(q));
  return choices.pop();
}

/** Outer rings with the holes in them. The largest comes first. */
function group(rings: Piece[][]): ArcShape {
  const found = rings
    .map((pieces) => ({
      arcs: pieces.map(({ index }) => index),
      points: pieces.flatMap(({ points }) => points.slice(1)),
    }))
    .map((ring) => ({ ...ring, area: ringArea(ring.points) }));
  const polygons = found
    .filter(({ area }) => area > 0)
    .sort((r, s) => s.area - r.area)
    .map((outer) => ({ outer, rings: [outer.arcs] }));
  for (const hole of found) {
    if (hole.area > 0) continue;
    const around = polygons.findLast(
      ({ outer }) => outer.area > -hole.area && isAround(outer.points, hole.points),
    );
    if (!around) throw new Error(`a hole in nothing at ${String(hole.points[0])}`);
    around.rings.push(hole.arcs);
  }
  return polygons.map(({ rings: list }) => list);
}

/** Whether a ring holds another that it does not cross. */
function isAround(outer: Point[], inner: Point[]): boolean {
  const corners = new Set(outer.map(keyOf));
  const free = inner.find((point) => !corners.has(keyOf(point))) ?? inner[0];
  return free !== undefined && holdsPoint(outer, free);
}

export function holdsPoint(ring: Point[], [x, y]: Point): boolean {
  let inside = false;
  ring.forEach((b, i) => {
    const a = ring.at(i - 1) ?? b;
    if (a[1] > y === b[1] > y) return;
    if (x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) inside = !inside;
  });
  return inside;
}
