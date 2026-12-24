// Areas as edges that say what lies on each side. Positions are whole numbers of 1e-5 degrees,
// longitude first, as in the data files.

export type Point = readonly [number, number];
export type Ring = Point[];
/** Each an outer ring and its holes. */
export type Shape = Ring[][];

/** The face is the code of an area, or '' outside all of them. */
export interface Edge {
  a: Point;
  b: Point;
  left: string;
  right: string;
}

export const UNITS = 1e5;
const EARTH_RADIUS_M = 6371008.8;
const RADIANS = Math.PI / 180;
export const METRES = (EARTH_RADIUS_M * RADIANS) / UNITS;

export const round = (lon: number, lat: number): Point => [
  Math.round(lon * UNITS),
  Math.round(lat * UNITS),
];

/** How much shorter a unit of longitude is at `y`. */
export const narrowing = (y: number): number => Math.cos((y / UNITS) * RADIANS);

/** One number for each point, the same for equal points. */
export const keyOf = ([x, y]: Point): number => (x + 400 * UNITS) * 2 ** 25 + (y + 90 * UNITS);

/** Above 0 if `c` is to the left of `a` to `b`. */
export const cross = (a: Point, b: Point, c: Point): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Square metres on the globe, above 0 if the ring goes against the clock. */
export function ringArea(ring: Ring): number {
  let area = 0;
  ring.forEach((b, i) => {
    const a = ring.at(i - 1) ?? b;
    area += edgeArea(a, b);
  });
  return area;
}

/** An edge's part in the area of what lies to its left. */
export function edgeArea(a: Point, b: Point): number {
  const sines = Math.sin((b[1] / UNITS) * RADIANS) - Math.sin((a[1] / UNITS) * RADIANS);
  return ((a[0] + b[0]) / 2) * (RADIANS / UNITS) * sines * EARTH_RADIUS_M ** 2;
}

/** In metres, on a plane that is true near `p`. */
export function distance(p: Point, a: Point, b: Point): number {
  const scale = narrowing(p[1]);
  const x = (a[0] - p[0]) * scale;
  const y = a[1] - p[1];
  const dx = (b[0] - a[0]) * scale;
  const dy = b[1] - a[1];
  const length = dx ** 2 + dy ** 2;
  const along = length === 0 ? 0 : Math.min(1, Math.max(0, -(x * dx + y * dy) / length));
  return Math.hypot(x + along * dx, y + along * dy) * METRES;
}

/** The edges of areas. Where two areas share an edge it is one, with both its sides. */
export function edgesOf(areas: Iterable<[code: string, shape: Shape]>): Edge[] {
  const edges = new EdgeSet();
  for (const [code, shape] of areas) {
    for (const rings of shape) {
      rings.forEach((ring, i) => {
        // An outer ring goes against the clock and a hole with it: the area is to the left.
        const turn = ringArea(ring) > 0 !== (i === 0);
        ring.forEach((b, j) => {
          const a = ring.at(j - 1) ?? b;
          if (turn) edges.add({ a: b, b: a, left: code, right: '' });
          else edges.add({ a, b, left: code, right: '' });
        });
      });
    }
  }
  return edges.list();
}

/**
 * Edges at the same two points become one, or as many as an area lies beside it more than once. What
 * cancels out, as a spike does, goes.
 */
export class EdgeSet {
  readonly #points = new Map<number, number>();
  readonly #edges = new Map<number, { a: Point; b: Point; sides: Map<string, number> }>();

  add({ a, b, left, right }: Edge): void {
    const forward = keyOf(a) < keyOf(b);
    if (keyOf(a) === keyOf(b)) return;
    const [from, to] = forward ? [a, b] : [b, a];
    const key = this.#id(from) * 2 ** 26 + this.#id(to);
    let edge = this.#edges.get(key);
    if (!edge) this.#edges.set(key, (edge = { a: from, b: to, sides: new Map() }));
    const sign = forward ? 1 : -1;
    edge.sides.set(left, (edge.sides.get(left) ?? 0) + sign);
    edge.sides.set(right, (edge.sides.get(right) ?? 0) - sign);
  }

  list(): Edge[] {
    const edges: Edge[] = [];
    for (const { a, b, sides } of this.#edges.values()) {
      // '' is only there where nothing else is.
      const faces = [...sides].filter(([face, count]) => face !== '' && count !== 0);
      const left = faces.filter(([, count]) => count > 0);
      const right = faces.filter(([, count]) => count < 0);
      if (left.length > 1 || right.length > 1) {
        throw new Error(`areas overlap at ${a.join()}: ${faces.join()}`);
      }
      const edge = { a, b, left: left[0]?.[0] ?? '', right: right[0]?.[0] ?? '' };
      const times = Math.max(0, ...faces.map(([, count]) => Math.abs(count)));
      for (let i = 0; i < times; i++) edges.push(edge);
    }
    return edges;
  }

  #id(point: Point): number {
    const key = keyOf(point);
    let id = this.#points.get(key);
    if (id === undefined) this.#points.set(key, (id = this.#points.size));
    return id;
  }
}
