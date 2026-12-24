// CTRY-72: how often a place is in another area than in the source at full detail.
import { holds, type Area, type Place } from '../../src/domain/geo.ts';
import { cellsIn, cellsOf, push } from './grid.ts';
import { Locator } from './overlay.ts';
import { distance, METRES, narrowing, UNITS, type Edge, type Point } from './planar.ts';

export interface Limits {
  /** Metres from a border between two areas on land, and from the coast. */
  border: number;
  coast: number;
}

/** The edges of the source, and what the face of the sea is called. */
export interface Truth {
  edges: Edge[];
  sea: string;
}

export interface Sample {
  place: Place;
  /** Codes, or '' at sea and outside. */
  code: string;
}

const NEAR_M = 1000;

/** Places that are further from borders and coasts than the limits, half of them near one. */
export function samplePlaces({ edges, sea }: Truth, limits: Limits, count: number): Sample[] {
  const locator = new Locator(edges);
  const near = new Near(edges, NEAR_M);
  const random = seeded(1);
  const box = boxOf(edges);
  // Between the positions of the data, so that no place is on an edge.
  const pick = (low: number, high: number): number =>
    Math.floor(low + random() * (high - low)) + 0.5;
  const anywhere = (): Point => [pick(box[0], box[2]), pick(box[1], box[3])];
  const nearEdge = (): Point => {
    const edge = edges[Math.floor(random() * edges.length)];
    if (!edge) return anywhere();
    const reach = NEAR_M / METRES;
    const wide = reach / narrowing(edge.a[1]);
    return [pick(edge.a[0] - wide, edge.a[0] + wide), pick(edge.a[1] - reach, edge.a[1] + reach)];
  };
  const isFar = ({ left, right }: Edge, metres: number): boolean =>
    metres > (left === sea || right === sea ? limits.coast : limits.border);
  const samples: Sample[] = [];
  while (samples.length < count) {
    const wantNear = samples.length < count / 2;
    const point = wantNear ? nearEdge() : anywhere();
    const face = locator.at(...point);
    if (face === '') continue;
    const around = near.to(point);
    if (wantNear && around.length === 0) continue;
    if (!around.every(({ edge, metres }) => isFar(edge, metres))) continue;
    const [x, y] = point;
    samples.push({ place: { lon: x / UNITS, lat: y / UNITS }, code: face === sea ? '' : face });
  }
  return samples;
}

/** The places that are not in the area they should be in, or in another as well. */
export function wrongPlaces(samples: Sample[], areas: Map<string, Area>): Sample[] {
  return samples.filter(({ place, code }) => {
    const found = [...areas].filter(([, area]) => holds(area, place)).map(([other]) => other);
    return found.join() !== code;
  });
}

/** The edges within a distance of a point. */
class Near {
  readonly #grid = new Map<number, Edge[]>();
  readonly #metres: number;

  constructor(edges: Edge[], metres: number) {
    this.#metres = metres;
    for (const edge of edges) {
      for (const cell of cellsOf(edge.a, edge.b)) push(this.#grid, cell, edge);
    }
  }

  to(point: Point): { edge: Edge; metres: number }[] {
    const [x, y] = point;
    const tall = this.#metres / METRES;
    const wide = tall / narrowing(y);
    const cells = [...cellsIn(x - wide, y - tall, x + wide, y + tall)];
    return [...new Set(cells.flatMap((cell) => this.#grid.get(cell) ?? []))]
      .map((edge) => ({ edge, metres: distance(point, edge.a, edge.b) }))
      .filter(({ metres }) => metres <= this.#metres);
  }
}

function boxOf(edges: Edge[]): [number, number, number, number] {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { a } of edges) {
    west = Math.min(west, a[0]);
    south = Math.min(south, a[1]);
    east = Math.max(east, a[0]);
    north = Math.max(north, a[1]);
  }
  return [west, south, east, north];
}

/** The same numbers every time, from 0 to 1. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}
