// Lays several sets of areas over each other: every edge is cut where it meets another, until none
// cross, so that what lies beside each piece is known for every set without tolerance.
import { Cover } from './cover.ts';
import { cellsOf, push } from './grid.ts';
import { cross, EdgeSet, keyOf, type Edge, type Point } from './planar.ts';

/** An edge, and for each set of areas what lies on its sides. The cover is the last. */
export interface Laid {
  a: Point;
  b: Point;
  left: string[];
  right: string[];
}

interface Line {
  a: Point;
  b: Point;
}

const BAND = 500;
/**
 * An edge nearer to a point than this is taken through it. Else edges that run side by side are cut
 * again and again. With more, an edge would be taken through both corners it passes between.
 */
const SNAP = 0.49;

/**
 * The areas of a set do not overlap. Those of the `cover` are one, and may: they are all it has, so
 * what it covers is 'covered'.
 */
export function overlay(sets: Edge[][], cover: Edge[]): Laid[] {
  const cut = cutAll([...sets, cover]);
  const covered = new Cover(cut.pop() ?? []);
  const pieces = cut.map(merge);
  const locators = pieces.map((edges) => new Locator(edges));
  const laid = new Map<string, Laid>();
  const pieceAt = (a: Point, b: Point): Laid => {
    const key = `${String(keyOf(a))} ${String(keyOf(b))}`;
    const known = laid.get(key);
    if (known) return known;
    // A piece is wholly inside one face of each set that it is not an edge of.
    const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const faces = locators.map((locator) => locator.at(x, y));
    const piece = { a, b, left: [...faces], right: faces };
    laid.set(key, piece);
    return piece;
  };
  pieces.forEach((edges, set) => {
    for (const { a, b, left, right } of edges) {
      const piece = pieceAt(a, b);
      piece.left[set] = left;
      piece.right[set] = right;
    }
  });
  for (const { a, b } of covered.edges) pieceAt(a, b);
  for (const piece of laid.values()) {
    const [left, right] = covered.sides(piece.a, piece.b);
    piece.left.push(left);
    piece.right.push(right);
  }
  return [...laid.values()];
}

function merge(edges: Edge[]): Edge[] {
  const set = new EdgeSet();
  for (const edge of edges) set.add(edge);
  return set.list();
}

/** What a point lies in: the side of the nearest edge to the west of it. */
export class Locator {
  readonly #bands = new Map<number, Edge[]>();

  constructor(edges: Edge[]) {
    for (const edge of edges) {
      const [low, high] = order(edge.a[1], edge.b[1]);
      for (let band = Math.floor(low / BAND); band <= Math.floor(high / BAND); band++) {
        push(this.#bands, band, edge);
      }
    }
  }

  at(x: number, y: number): string {
    let nearest = -Infinity;
    let nearestLean = 0;
    let face = '';
    for (const { a, b, left, right } of this.#bands.get(Math.floor(y / BAND)) ?? []) {
      if (a[1] > y === b[1] > y) continue;
      const lean = (b[0] - a[0]) / (b[1] - a[1]);
      const low = b[1] > a[1] ? a : b;
      const crossing = low[0] + (y - low[1]) * lean;
      if (crossing >= x || crossing < nearest) continue;
      // Edges that meet here: the one further to the east just above.
      if (crossing === nearest && lean <= nearestLean) continue;
      nearest = crossing;
      nearestLean = lean;
      face = b[1] > a[1] ? right : left;
    }
    return face;
  }
}

interface Part extends Edge {
  set: number;
  /** Not yet held against the others. */
  isNew: boolean;
}

function cutAll(sets: Edge[][]): Edge[][] {
  let edges = sets.flatMap((list, set) => list.map((edge) => ({ ...edge, set, isNew: true })));
  for (;;) {
    const cuts = findCuts(edges);
    if (cuts.size === 0) return sets.map((_, i) => edges.filter(({ set }) => set === i));
    edges = edges.flatMap((edge) => split(edge, cuts.get(edge)));
  }
}

function findCuts(edges: Part[]): Map<Part, Point[]> {
  const grid = new Map<number, Part[]>();
  for (const edge of edges) for (const cell of cellsOf(edge.a, edge.b)) push(grid, cell, edge);
  const cuts = new Map<Part, Point[]>();
  for (const here of grid.values()) {
    if (!here.some(({ isNew }) => isNew)) continue;
    here.forEach((e, i) => {
      for (let j = 0; j < i; j++) {
        const f = here[j];
        if (!f || !(e.isNew || f.isNew)) continue;
        for (const point of meetings(e, f, SNAP)) {
          if (isWithin(point, e)) push(cuts, e, point);
          if (isWithin(point, f)) push(cuts, f, point);
        }
      }
    });
  }
  return cuts;
}

function split(edge: Part, cuts?: Point[]): Part[] {
  if (!cuts) {
    edge.isNew = false;
    return [edge];
  }
  const { a, b } = edge;
  const along = ([x, y]: Point): number => (x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1]);
  const points = [a, ...cuts.sort((p, q) => along(p) - along(q)), b];
  return points.slice(1).flatMap((to, i) => {
    const from = points[i] ?? to;
    return same(from, to) ? [] : [{ ...edge, a: from, b: to, isNew: true }];
  });
}

/**
 * Where two edges cross, or the ends of one that lie on the other: nearer to it than `reach`, which
 * has to be 0 to ask whether they truly meet.
 */
export function meetings(e: Line, f: Line, reach = 0): Point[] {
  if (apart(e, f, 0, reach) || apart(e, f, 1, reach)) return [];
  const on = [
    ...[f.a, f.b].filter((point) => isOn(point, e, reach)),
    ...[e.a, e.b].filter((point) => isOn(point, f, reach)),
  ];
  if (on.length > 0) return on;
  const fa = cross(e.a, e.b, f.a);
  const fb = cross(e.a, e.b, f.b);
  const ea = cross(f.a, f.b, e.a);
  const eb = cross(f.a, f.b, e.b);
  if (fa * fb >= 0 || ea * eb >= 0) return [];
  const along = ea / (ea - eb);
  const at = (i: 0 | 1): number => Math.round(e.a[i] + along * (e.b[i] - e.a[i]));
  return [[at(0), at(1)]];
}

const same = (p: Point, q: Point): boolean => p[0] === q[0] && p[1] === q[1];

const isWithin = (p: Point, { a, b }: Line): boolean => !same(p, a) && !same(p, b);

function apart(e: Line, f: Line, i: 0 | 1, reach: number): boolean {
  const [lowE, highE] = order(e.a[i], e.b[i]);
  const [lowF, highF] = order(f.a[i], f.b[i]);
  return highE + reach < lowF || highF + reach < lowE;
}

function isOn(point: Point, { a, b }: Line, reach: number): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const along = (point[0] - a[0]) * dx + (point[1] - a[1]) * dy;
  const square = dx ** 2 + dy ** 2;
  const isBeside = along >= 0 && along <= square;
  return isBeside && cross(a, b, point) ** 2 <= reach ** 2 * square;
}

const order = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
