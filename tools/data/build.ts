// From edges at full detail to a file of areas, the same for every country.
import { decodeAreas, type AreasFile } from '../../src/domain/areas.ts';
import { makeArea } from '../../src/domain/geo.ts';
import { samplePlaces, wrongPlaces } from './accuracy.ts';
import { arcsOf, shapeOf } from './arcs.ts';
import { encodeAreas } from './encode.ts';
import { withoutIslets } from './islets.ts';
import type { Laid } from './overlay.ts';
import { edgeArea, type Edge } from './planar.ts';
import { simplify } from './simplify.ts';

/** In metres. */
export interface Limits {
  /** How far a border, and a coast, may be from where it is in the source. */
  border: number;
  coast: number;
  /** An islet is left out only if land that is kept is this near. */
  islet: number;
}

/** CTRY-72. */
export const LIMITS: Limits = { border: 50, coast: 200, islet: 3000 };
const SAMPLES = 10_000;

/** What the sea is called where it is a face. */
export const SEA = 'sea';

// Rounding, and a globe that is taken as flat nearby, are in what is left.
const SHARE = 0.98;

/** The edges between faces, each the one that `face` makes of an edge's sides. */
export function edgesBetween(laid: Laid[], face: (sides: string[]) => string): Edge[] {
  return laid
    .map(({ a, b, left, right }) => ({ a, b, left: face(left), right: face(right) }))
    .filter(({ left, right }) => left !== right);
}

/** The areas of one level, and the territory of all of them with the sea. */
export function buildAreas(
  edges: Edge[],
  level: string,
  limits: Limits,
  hasTerritory: boolean,
): AreasFile {
  const arcs = simplify(
    withoutIslets(arcsOf(edges), { sea: SEA, thin: limits.coast, near: limits.islet }),
    ({ left, right }) => SHARE * ([left, right].includes(SEA) ? limits.coast : limits.border),
  );
  const codes = [...new Set(edges.flatMap(({ left, right }) => [left, right]))]
    .filter((code) => code !== '' && code !== SEA)
    .sort();
  const areas = {
    [level]: Object.fromEntries(
      codes.map((code) => [code, shapeOf(arcs, (face) => face === code)]),
    ),
  };
  const territory = shapeOf(arcs, (face) => face !== '');
  return encodeAreas(arcs, hasTerritory ? { territory, areas } : { areas });
}

/** CTRY-72. */
export function checkAccuracy(level: string, edges: Edge[], file: AreasFile): void {
  const decoded = decodeAreas(file).areas.get(level) ?? new Map<string, never>();
  const areas = new Map([...decoded].map(([code, polygons]) => [code, makeArea(polygons)]));
  const faces = new Set(edges.flatMap(({ left, right }) => [left, right]));
  faces.delete('');
  faces.delete(SEA);
  if (areas.size !== faces.size) throw new Error(`${level}: an area is missing`);
  const wrong = wrongPlaces(samplePlaces({ edges, sea: SEA }, LIMITS, SAMPLES), areas);
  if (wrong.length > 0) throw new Error(`${level}: wrong at ${JSON.stringify(wrong.slice(0, 5))}`);
  const points = file.arcs.reduce((sum, arc) => sum + arc.length / 2, 0);
  console.log(`${level}: ${String(areas.size)} areas, ${String(points)} points`);
}

/** Square metres by face. */
export function areasOf(edges: Edge[]): Map<string, number> {
  const areas = new Map<string, number>();
  const add = (face: string, area: number): void => {
    areas.set(face, (areas.get(face) ?? 0) + area);
  };
  for (const { a, b, left, right } of edges) {
    add(left, edgeArea(a, b));
    add(right, -edgeArea(a, b));
  }
  return areas;
}
