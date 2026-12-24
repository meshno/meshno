import type { CountryData, ZoneData } from './country';
import type { Polygons, Position } from './geo';

/** The arcs of each ring of each polygon, `~i` for one that runs the other way. */
export type ArcPolygons = number[][][];

/**
 * A file of areas. Where areas share a border they share its arcs. Positions are whole numbers of
 * 1e-5 degrees, longitude first; each but the first of an arc is how far it is from the one before.
 */
export interface AreasFile {
  arcs: number[][];
  territory?: ArcPolygons;
  /** By level, then by code. */
  areas: Record<string, Record<string, ArcPolygons>>;
}

export interface Areas {
  territory?: Polygons;
  areas: Map<string, Map<string, Polygons>>;
}

const UNITS = 1e5;

export function decodeAreas({ arcs, territory, areas }: AreasFile): Areas {
  const forward = arcs.map(decodeArc);
  const polygonsOf = (polygons: ArcPolygons): Polygons =>
    polygons.map((rings) => rings.map((ring) => joinArcs(ring.map((i) => arcAt(forward, i)))));
  const decoded = new Map(
    Object.entries(areas).map(([level, codes]) => [
      level,
      new Map(Object.entries(codes).map(([code, polygons]) => [code, polygonsOf(polygons)])),
    ]),
  );
  return { ...(territory && { territory: polygonsOf(territory) }), areas: decoded };
}

/** A country's data from its files of zones and of areas. */
export function joinData(zones: Record<string, ZoneData[]>[], files: AreasFile[]): CountryData {
  const decoded = files.map(decodeAreas);
  const territory = decoded.flatMap((file) => file.territory ?? []);
  const joined: Record<string, ZoneData[]> = {};
  for (const [level, list] of zones.flatMap((levels) => Object.entries(levels))) {
    if (joined[level]) throw new Error(`the level ${level} is in two files`);
    joined[level] = list.map((zone) => ({ ...zone }));
  }
  for (const [level, codes] of decoded.flatMap(({ areas }) => [...areas])) {
    const byCode = new Map(joined[level]?.map((zone) => [zone.code, zone]));
    for (const [code, area] of codes) {
      const zone = byCode.get(code);
      if (!zone) throw new Error(`no zone ${code} on ${level}, which has an area`);
      if (zone.area) throw new Error(`the area of ${code} on ${level} is in two files`);
      zone.area = area;
    }
  }
  return { territory, zones: joined };
}

/** A ring. Each arc ends where the next one starts, and that position is there once. */
function joinArcs(arcs: Position[][]): Position[] {
  arcs.forEach((arc, i) => {
    const [end, start] = [arc.at(-1), arcs[(i + 1) % arcs.length]?.[0]];
    if (String(end) !== String(start)) throw new Error(`a ring is open at ${String(end)}`);
  });
  return arcs.flatMap((arc) => arc.slice(0, -1));
}

function arcAt(forward: Position[][], index: number): Position[] {
  const arc = forward[index < 0 ? ~index : index];
  if (!arc) throw new Error(`no arc ${String(index)}`);
  return index < 0 ? arc.toReversed() : arc;
}

function decodeArc(arc: number[]): Position[] {
  const positions: Position[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i + 1 < arc.length; i += 2) {
    x += arc[i] ?? 0;
    y += arc[i + 1] ?? 0;
    positions.push([x / UNITS, y / UNITS]);
  }
  return positions;
}
