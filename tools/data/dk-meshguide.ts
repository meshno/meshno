// The areas that meshguide.dk draws: they may overlap, and are kept as they are (CTRY-82).
import type { AreasFile } from '../../src/domain/areas.ts';
import type { ZoneData } from '../../src/domain/country.ts';
import { arcsOf, shapeOf } from './arcs.ts';
import { encodeAreas } from './encode.ts';
import { push } from './grid.ts';
import type { Source } from './no-sources.ts';
import { distance, keyOf, METRES, narrowing, ringArea, type Edge, type Point } from './planar.ts';

/** As a face: the areas on one side of an edge, of those that have it. */
const JOIN = ' ';

/** The areas of one level. An arc has one area on each side at most, as elsewhere (CTRY-73). */
export function encodeDrawn(level: string, areas: Source[]): AreasFile {
  const arcs = arcsOf(drawnEdges(areas));
  const shapes = areas.map(({ code }) => shapeOf(arcs, (face) => face.split(JOIN).includes(code)));
  const used = new Set<number>();
  const own = (index: number): number => {
    let arc = index;
    if (used.has(index)) {
      const copy = arcs.push(...arcs.slice(index < 0 ? ~index : index).slice(0, 1)) - 1;
      arc = index < 0 ? ~copy : copy;
    }
    used.add(arc);
    return arc;
  };
  const list = areas.map(({ code }, i) => [
    code,
    shapes[i]?.map((rings) => rings.map((ring) => ring.map(own))),
  ]);
  return encodeAreas(arcs, {
    areas: { [level]: Object.fromEntries(list) as AreasFile['areas'][string] },
  });
}

function drawnEdges(areas: Source[]): Edge[] {
  const edges = new Map<string, { a: Point; b: Point; left: string[]; right: string[] }>();
  for (const { code, shape } of areas) {
    for (const ring of shape.flat()) {
      const isLeft = ringArea(ring) > 0;
      ring.forEach((to, i) => {
        const from = ring.at(i - 1) ?? to;
        const forward = keyOf(from) < keyOf(to);
        if (keyOf(from) === keyOf(to)) return;
        const [a, b] = forward ? [from, to] : [to, from];
        const key = `${a.join()} ${b.join()}`;
        const edge = edges.get(key) ?? { a, b, left: [], right: [] };
        edges.set(key, edge);
        edge[isLeft === forward ? 'left' : 'right'].push(code);
      });
    }
  }
  return [...edges.values()].map(({ a, b, left, right }) => ({
    a,
    b,
    left: left.sort().join(JOIN),
    right: right.sort().join(JOIN),
  }));
}

/** The levels of a postcode's first one to four digits, the broadest first. */
const LAYERS = ['postnr1', 'postnr2', 'postnr3', 'postnr4'];
const PREFIX = 'dk';

/** The region names of a postcode's layers: `dk5230` is in `dk5`, `dk52`, `dk523` and `dk5230`. */
export function layersOf(code: string): [level: string, name: string][] {
  if (!/^dk\d{4}$/.test(code)) throw new Error(`not a postcode: ${code}`);
  return LAYERS.map((level, i) => [level, code.slice(0, PREFIX.length + i + 1)]);
}

/** The postcodes, with what they are in and beside, and the zones of their layers. */
export function postcodeZones(postcodes: Source[], withinKm: number): Record<string, ZoneData[]> {
  const beside = besideOf(postcodes, withinKm);
  const layers = new Map(LAYERS.map((level) => [level, new Set<string>()]));
  for (const { code } of postcodes) {
    for (const [level, name] of layersOf(code)) layers.get(level)?.add(name);
  }
  const named = [...layers].map(([level, names]): [string, ZoneData[]] => [
    level,
    [...names].sort().map((name) => ({ code: name, name })),
  ]);
  const areas = postcodes.map(({ code, name }): ZoneData => ({
    code,
    name,
    in: Object.fromEntries(layersOf(code).map(([level, group]) => [level, [group]])),
    beside: beside.get(code) ?? {},
  }));
  return { ...Object.fromEntries(named), postomrade: areas };
}

/** For each area those of the others that are near, to the km from border to border (CTRY-76). */
export function besideOf(areas: Source[], withinKm: number): Map<string, Record<string, number>> {
  const lists = areas.map(({ code, shape }) => ({
    code,
    edges: edgesIn(shape),
    box: boxOf(shape),
  }));
  const found = new Map<string, [string, number][]>();
  lists.forEach((one, i) => {
    for (const other of lists.slice(0, i)) {
      if (apart(one.box, other.box) > withinKm * 1000) continue;
      const metres = Math.min(nearest(one.edges, other.edges), nearest(other.edges, one.edges));
      if (metres > withinKm * 1000) continue;
      const km = Math.round(metres) / 1000;
      push(found, one.code, [other.code, km] as [string, number]);
      push(found, other.code, [one.code, km] as [string, number]);
    }
  });
  return new Map(
    [...found].map(([code, list]) => [
      code,
      Object.fromEntries(list.sort(([a], [b]) => (a < b ? -1 : 1))),
    ]),
  );
}

const edgesIn = (shape: Source['shape']): [Point, Point][] =>
  shape.flat().flatMap((ring) => ring.map((b, i): [Point, Point] => [ring.at(i - 1) ?? b, b]));

type Box = [west: number, south: number, east: number, north: number];

function boxOf(shape: Source['shape']): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of shape.flat(2)) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return box;
}

/** Metres that the areas in two boxes are apart, at the least. */
function apart(one: Box, other: Box): number {
  const x = Math.max(one[0] - other[2], other[0] - one[2], 0);
  const y = Math.max(one[1] - other[3], other[1] - one[3], 0);
  return Math.max(x * narrowing(Math.max(one[3], other[3])), y) * METRES;
}

/** Metres from the corners of some edges to others: the least of both ways is between borders. */
function nearest(from: [Point, Point][], to: [Point, Point][]): number {
  let least = Infinity;
  for (const [corner] of from) {
    for (const [a, b] of to) least = Math.min(least, distance(corner, a, b));
  }
  return least;
}
