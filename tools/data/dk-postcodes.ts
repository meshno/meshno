// Areas of postcodes from addresses: a place has the postcode of the nearest (chapter 03).
import { cellsIn, push } from './grid.ts';
import { readOsm, type Source } from './osm.ts';
import {
  EdgeSet,
  keyOf,
  METRES,
  narrowing,
  round,
  UNITS,
  type Edge,
  type Point,
} from './planar.ts';

const APART_M = 100;
const REACH_M = 2000;
const EARTH_RADIUS_M = 6371008.8;
const RADIANS = Math.PI / 180;

export interface Address {
  code: string;
  point: Point;
}

/** One address for each postcode in each 100 m, and by postcode the name that most of them give. */
export function readAddresses(
  source: Source,
  isInside: (point: Point) => boolean,
): { addresses: Address[]; names: Map<string, string> } {
  const addresses: Address[] = [];
  const taken = new Set<number>();
  const near = new Grid();
  const cities = new Map<string, Map<string, number>>();
  readOsm(source, {
    node: ({ lon, lat, tags }) => {
      const code = tags.get('addr:postcode') ?? '';
      if (!/^\d{4}$/.test(code) || !tags.has('addr:housenumber')) return;
      const city = tags.get('addr:city') ?? '';
      const counts = cities.get(code) ?? new Map<string, number>();
      cities.set(code, counts.set(city, (counts.get(city) ?? 0) + 1));
      const point = round(lon, lat);
      if (near.within(point, APART_M).some(({ address }) => address.code === code)) return;
      if (taken.has(keyOf(point)) || !isInside(point)) return;
      taken.add(keyOf(point));
      addresses.push({ code, point });
      near.add({ code, point });
    },
  });
  const kept = new Set(addresses.map(({ code }) => code));
  const names = [...cities]
    .filter(([code]) => kept.has(code))
    .map(([code, counts]): [string, string] => [
      code,
      [...counts].sort(([, m], [, n]) => n - m)[0]?.[0] ?? '',
    ]);
  return { addresses, names: new Map(names.sort(([a], [b]) => (a < b ? -1 : 1))) };
}

class Grid {
  readonly #cells = new Map<number, { address: Address; index: number }[]>();
  #count = 0;

  add(address: Address): void {
    const [x, y] = address.point;
    for (const cell of cellsIn(x, y, x, y))
      push(this.#cells, cell, { address, index: this.#count });
    this.#count++;
  }

  /** The nearest first. */
  within([x, y]: Point, metres: number): { address: Address; index: number; far: number }[] {
    const tall = metres / METRES;
    const wide = tall / narrowing(y);
    return [...cellsIn(x - wide, y - tall, x + wide, y + tall)]
      .flatMap((cell) => this.#cells.get(cell) ?? [])
      .map(({ address, index }) => {
        const [u, v] = address.point;
        const far = Math.hypot((u - x) * narrowing((y + v) / 2), v - y) * METRES;
        return { address, index, far };
      })
      .filter(({ far }) => far <= metres)
      .sort((a, b) => a.far - b.far || a.index - b.index);
  }
}

/** A place on the globe, seen from its middle. */
type Vector = readonly [number, number, number];

const plus = (a: Vector, b: Vector, times: number): Vector => [
  a[0] + times * b[0],
  a[1] + times * b[1],
  a[2] + times * b[2],
];
const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossOf = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vector): Vector => plus([0, 0, 0], a, 1 / Math.sqrt(dot(a, a)));

function vectorOf([x, y]: Point): Vector {
  const [lon, lat] = [(x / UNITS) * RADIANS, (y / UNITS) * RADIANS];
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

const pointOf = ([x, y, z]: Vector): Point =>
  round(Math.atan2(y, x) / RADIANS, Math.atan2(z, Math.hypot(x, y)) / RADIANS);

/** A corner of a cell, and the address that the edge from it on is halfway to. */
interface Corner {
  at: Vector;
  next: number;
}

const OUTSIDE = -1;

/** The edges between the postcodes of the nearest addresses, up to 2 km from one. */
export function nearestEdges(addresses: Address[]): Edge[] {
  const grid = new Grid();
  for (const address of addresses) grid.add(address);
  const vectors = addresses.map(({ point }) => vectorOf(point));
  const edges = new EdgeSet();
  addresses.forEach(({ code, point }, i) => {
    const around = grid.within(point, 2 * REACH_M).map(({ index }) => index);
    const ring = ringAround(i, cellOf(i, around, vectors), vectors).map(pointOf);
    ring.forEach((b, j) => {
      edges.add({ a: ring.at(j - 1) ?? b, b, left: code, right: '' });
    });
  });
  return edges.list();
}

/** What is nearer to an address than to any other, against the clock. It may reach past 2 km. */
function cellOf(i: number, around: number[], vectors: Vector[]): Corner[] {
  const at = vectors[i] ?? [0, 0, 0];
  const [east, north] = axesAt(at);
  const wide = (2 * REACH_M) / EARTH_RADIUS_M;
  let cell = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([x = 0, y = 0]): Corner => ({
    at: plus(plus(at, east, x * wide), north, y * wide),
    next: OUTSIDE,
  }));
  for (const j of around) {
    if (j === i) continue;
    // Above 0 where `i` is the nearer.
    const towards = plus(at, vectors[j] ?? at, -1);
    const sides = cell.map((corner) => dot(corner.at, towards));
    if (sides.every((side) => side >= 0)) continue;
    cell = cell.flatMap((corner, k) => {
      const after = cell[(k + 1) % cell.length] ?? corner;
      const [side = 0, sideAfter = 0] = [sides[k], sides[(k + 1) % cell.length]];
      const here = side >= 0 ? [corner] : [];
      if (side >= 0 === sideAfter >= 0) return here;
      const between = plus(corner.at, plus(after.at, corner.at, -1), side / (side - sideAfter));
      return [...here, { at: between, next: side >= 0 ? j : corner.next }];
    });
  }
  return cell;
}

function axesAt(at: Vector): [east: Vector, north: Vector] {
  const east = unit([-at[1], at[0], 0]);
  return [east, crossOf(at, east)];
}

/**
 * The cell within 2 km. Corners are worked out from the addresses they are between, in the same order
 * for each of these, so that neighbours have the very same.
 */
function ringAround(i: number, cell: Corner[], vectors: Vector[]): Vector[] {
  const vector = (j: number): Vector => vectors[j] ?? [0, 0, 0];
  const at = vector(i);
  const parts = cell.flatMap(({ next }, k): [Vector, Vector][] => {
    if (next === OUTSIDE) return [];
    const others = [cell.at(k - 1), cell[(k + 1) % cell.length]].map((to) => to?.next ?? OUTSIDE);
    const [before, after] = others.map((other) =>
      other === OUTSIDE ? null : reachedCorner([i, next, other].toSorted(byNumber).map(vector)),
    );
    const middle = unit(plus(at, vector(next), 1));
    const isPassed = others.every(
      (other) => other === OUTSIDE || dot(middle, plus(at, vector(other), -1)) >= 0,
    );
    const ends = reachedEnds(i, next, vector);
    const from = before ?? (after || isPassed ? ends?.[0] : undefined);
    const to = after ?? (before || isPassed ? ends?.[1] : undefined);
    return from && to ? [[from, to]] : [];
  });
  if (parts.length === 0) return arc(at, -STEP / 2, TURN - STEP / 2);
  return parts.flatMap(([from, to], k) => {
    const after = parts[(k + 1) % parts.length]?.[0] ?? from;
    if (samePlace(to, after)) return [from, to];
    const start = bearing(at, to);
    const turn = (bearing(at, after) - start + TURN) % TURN;
    return [from, to, ...arc(at, start, start + turn)];
  });
}

const byNumber = (a: number, b: number): number => a - b;
const samePlace = (a: Vector, b: Vector): boolean => keyOf(pointOf(a)) === keyOf(pointOf(b));
const NEAR = Math.cos(REACH_M / EARTH_RADIUS_M);

/** As far from each of three, if that is within 2 km. */
function reachedCorner([a, b, c]: Vector[]): Vector | null {
  if (!a || !b || !c) return null;
  const middle = unit(crossOf(plus(a, b, -1), plus(a, c, -1)));
  const corner = dot(middle, a) < 0 ? plus([0, 0, 0], middle, -1) : middle;
  return dot(corner, a) >= NEAR ? corner : null;
}

/** Where what is halfway between two is 2 km from both, as it is gone along around the first. */
function reachedEnds(
  i: number,
  j: number,
  vector: (index: number) => Vector,
): [Vector, Vector] | undefined {
  const [low, high] = i < j ? [vector(i), vector(j)] : [vector(j), vector(i)];
  const middle = unit(plus(low, high, 1));
  const cos = NEAR / dot(middle, low);
  if (cos >= 1) return undefined;
  const along = unit(crossOf(low, high));
  const ends = [-1, 1].map((way) =>
    plus(plus([0, 0, 0], middle, cos), along, way * Math.sqrt(1 - cos ** 2)),
  );
  const [from, to] = i < j ? ends : ends.reverse();
  return from && to && !samePlace(from, to) ? [from, to] : undefined;
}

const TURN = 2 * Math.PI;
const STEP = TURN / 24;

/** Against the clock from the east. */
function bearing(at: Vector, to: Vector): number {
  const [east, north] = axesAt(at);
  return (Math.atan2(dot(to, north), dot(to, east)) + TURN) % TURN;
}

/** 2 km around a place, without its ends. */
function arc(at: Vector, start: number, end: number): Vector[] {
  const [east, north] = axesAt(at);
  const [near, far] = [NEAR, Math.sqrt(1 - NEAR ** 2)];
  const points: Vector[] = [];
  for (let k = Math.floor(start / STEP) + 1; k * STEP < end; k++) {
    const [x, y] = [far * Math.cos(k * STEP), far * Math.sin(k * STEP)];
    points.push(plus(plus(plus([0, 0, 0], at, near), east, x), north, y));
  }
  return points;
}
