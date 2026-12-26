// A country's regions of one level side by side, and who else carries one of them (MAP-102, MAP-103).
import {
  kmOf,
  regionName,
  type Airport,
  type Country,
  type Defaults,
  type Level,
  type Zone,
} from '../domain/country';
import { holds, kmToPoint, type Box, type Place, type Position } from '../domain/geo';
import { kmToZone, regionsAt, type Region, type Site } from '../domain/regions';
import { boundsOf, shapesOf, withOutline, type Shapes } from './shapes';

/** How many colours there are: enough for no two neighbours to have the same. */
export const TILE_COLOURS = 8;

export interface Mosaic {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    properties: {
      name: string;
      title: string;
      kind: 'area' | 'line' | 'point' | 'name' | 'cell';
      colour: number;
      size: number;
    };
    geometry: Shapes['features'][number]['geometry'];
  }[];
}

/** The levels that give regions. */
export const levelsOf = ({ file }: Country): Level[] =>
  file.levels.filter(({ tag }) => tag !== null);

/** Every region of a level; of airports, those that are the nearest somewhere in the country. */
export function regionsOfLevel(country: Country, level: Level, { airports }: Site): Region[] {
  const takesAirports = level.join?.some((rule) => rule.rule === 'nearest' && rule.of) ?? false;
  const zones: (Zone | Airport)[] = takesAirports
    ? serving(country, airports)
    : (country.zones.get(level.id) ?? []);
  return zones.flatMap((zone) => {
    const name = regionName(level, zone.code);
    if (name === null) return [];
    const ofLevel = { name, country: country.file.id, level: level.id, title: zone.name };
    return [{ ...ofLevel, under: null, why: { kind: 'inside' as const }, zone }];
  });
}

/** Those in the country, and those abroad that are the nearest somewhere on its land. */
function serving(country: Country, airports: Airport[]): Airport[] {
  const { sides } = cellsOf(airports, country);
  return airports.filter(({ retired, point: [lon, lat] }, i) => {
    return !retired && (sides.has(i) || holds(country.territory, { lat, lon }));
  });
}

/** Each region in a colour that no neighbour has, with its name where it is widest. */
export function mosaicOf(regions: Region[], country: Country, level: Level, site: Site): Mosaic {
  const shapes = regions.map((region) => shapesOf([region], site));
  const boxes = shapes.map(boundsOf);
  const features = tilesOf(regions, shapes, coloursOf(level, regions, shapes, boxes));
  if (level.join?.some((rule) => rule.rule === 'nearest' && rule.of)) {
    const geometry = {
      type: 'MultiLineString' as const,
      coordinates: cellsOf(site.airports, country).lines,
    };
    const properties = { name: '', title: '', kind: 'cell', colour: 0, size: 0 } as const;
    features.push({ type: 'Feature', properties, geometry });
  }
  return inLayers(features);
}

/**
 * The regions of one place, over each other: those it is inside in a colour each, and those it has
 * from outside in the map's own for neighbours (MAP-104). A country, or what every country has, lies
 * over the sea as well: only the one that is `chosen`.
 */
export function stackOf(
  regions: Region[],
  site: Site,
  chosen: string | null,
  everywhere: Country[],
): Mosaic {
  const drawn = regions.filter(({ zone, name }) => zone !== null || name === chosen);
  const shapes = drawn.map((region) => shapesOf([region], site, {}, everywhere));
  const colours = drawn.map(({ why }, i) =>
    why.kind === 'inside' || why.kind === 'always' ? i % TILE_COLOURS : -1,
  );
  return inLayers(tilesOf(drawn, shapes, colours));
}

/** The smaller over the larger, where they overlap, so that each is seen. */
function inLayers(features: Mosaic['features']): Mosaic {
  return {
    type: 'FeatureCollection',
    features: features.sort((a, b) => b.properties.size - a.properties.size),
  };
}

function tilesOf(regions: Region[], shapes: Shapes[], colours: number[]): Mosaic['features'] {
  return regions.flatMap(({ name, title, zone }, i): Mosaic['features'] => {
    const own = shapes[i];
    const box = own && boundsOf(own);
    if (!box) return [];
    const size = (box[2] - box[0]) * (box[3] - box[1]);
    const said = typeof title === 'string' ? title : title.en;
    const properties = { name, title: said, colour: colours[i] ?? 0, size };
    return [
      ...own.features.map(({ geometry, properties: { kind } }) => ({
        ...{ type: 'Feature' as const, geometry },
        properties: { ...properties, kind },
      })),
      {
        type: 'Feature',
        properties: { ...properties, kind: 'name' },
        geometry: { type: 'Point', coordinates: zone?.point ?? widestIn(own.features, box) },
      },
    ];
  });
}

/** Where its name is, if a repeater there gets it: one abroad may lie outside all countries (UI-101). */
export function middleOf(region: Region, site: Site): Place | null {
  const shapes = shapesOf([region], site);
  const box = boundsOf(shapes);
  if (!box) return null;
  const [lon, lat] = region.zone?.point ?? widestIn(shapes.features, box);
  const given = regionsAt({ lat, lon }, site) ?? [];
  return given.some(({ name }) => name === region.name) ? { lat, lon } : null;
}

function coloursOf(
  level: Level,
  regions: Region[],
  shapes: Shapes[],
  boxes: (Box | null)[],
): number[] {
  const near = regions.map(() => new Set<number>());
  const join = (a: number, b: number): void => {
    if (a === b) return;
    near[a]?.add(b);
    near[b]?.add(a);
  };
  // Neighbours share a corner.
  const byCorner = new Map<string, Set<number>>();
  shapes.forEach(({ features }, i) => {
    for (const { geometry } of features) {
      if (geometry.type !== 'MultiPolygon') continue;
      for (const position of geometry.coordinates.flat(2)) {
        const key = String(position);
        const there = byCorner.get(key) ?? new Set();
        for (const other of there) join(i, other);
        byCorner.set(key, there.add(i));
      }
    }
  });
  // Or overlap, as hand-drawn areas and circles do.
  boxes.forEach((a, i) => {
    boxes.forEach((b, j) => {
      if (j <= i || !a || !b || !(level.overlaps || regions[i]?.zone?.point)) return;
      if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) join(i, j);
    });
  });
  const colours = regions.map(() => -1);
  const byMost = regions
    .map((_, i) => i)
    .sort((a, b) => (near[b]?.size ?? 0) - (near[a]?.size ?? 0));
  for (const i of byMost) {
    const taken = [...(near[i] ?? [])].map((j) => colours[j]);
    const uses = Array.from({ length: TILE_COLOURS }, (_, k) => {
      const colour = (i + k) % TILE_COLOURS;
      return { colour, count: taken.filter((one) => one === colour).length };
    });
    colours[i] = uses.reduce((a, b) => (b.count < a.count ? b : a)).colour;
  }
  return colours;
}

/** From south to north, where it is measured. */
const LINES = 24;

/** The middle of the widest stretch of it from west to east. */
function widestIn(features: Shapes['features'], [west, south, east, north]: Box): Position {
  const edges = features.flatMap(({ geometry }) =>
    geometry.type === 'MultiLineString'
      ? geometry.coordinates.flatMap((line) => line.slice(1).map((b, i) => [line[i] ?? b, b]))
      : [],
  );
  let best: { at: Position; width: number } = {
    at: [(west + east) / 2, (south + north) / 2],
    width: 0,
  };
  for (let k = 1; k < LINES; k++) {
    const lat = south + ((north - south) * k) / LINES;
    const crossings = edges
      .flatMap(([a, b]) => {
        if (!a || !b || a[1] > lat === b[1] > lat) return [];
        return [a[0] + ((lat - a[1]) / (b[1] - a[1])) * (b[0] - a[0])];
      })
      .sort((a, b) => a - b);
    const shrink = Math.cos((lat * Math.PI) / 180);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const [from = 0, to = 0] = [crossings[i], crossings[i + 1]];
      const width = (to - from) * shrink;
      if (width > best.width) best = { at: [(from + to) / 2, lat], width };
    }
  }
  return best.at;
}

type Vector = [number, number, number];
/** A corner of a cell; `beside`: which other lies along the edge that starts there. */
interface Corner {
  x: number;
  y: number;
  beside: number | null;
}
const RADIANS = Math.PI / 180;
/** The pieces a line between two cells is cut in, to be left out at sea and abroad, km. */
const PIECE_KM = 5;

interface Cells {
  lines: Position[][];
  /** The airports, by their place in the list, that have a line at their side. */
  sides: Set<number>;
}
/** Worked out once for a country: its airports do not change. */
const known = new WeakMap<Country, Cells>();

/**
 * The lines from where one airport is the nearest to where the next is, on the country's land. Seen
 * from the globe's middle, on a flat sheet, places as far from two points are a straight line.
 */
function cellsOf(airports: Airport[], country: Country): Cells {
  const cells = known.get(country) ?? makeCells(airports, country);
  known.set(country, cells);
  return cells;
}

function makeCells(airports: Airport[], country: Country): Cells {
  const [west, south, east, north] = country.territory.box;
  const [lon0, lat0] = [((west + east) / 2) * RADIANS, ((south + north) / 2) * RADIANS];
  const up: Vector = vectorOf([lon0 / RADIANS, lat0 / RADIANS]);
  const right: Vector = [-Math.sin(lon0), Math.cos(lon0), 0];
  const ahead: Vector = [
    -Math.sin(lat0) * Math.cos(lon0),
    -Math.sin(lat0) * Math.sin(lon0),
    Math.cos(lat0),
  ];
  const positionOf = (x: number, y: number): Position => {
    const [a, b, c] = up.map((one, i) => one + x * (right[i] ?? 0) + y * (ahead[i] ?? 0)) as Vector;
    return [Math.atan2(b, a) / RADIANS, Math.atan2(c, Math.hypot(a, b)) / RADIANS];
  };
  const land = (country.zones.get(country.file.place.level) ?? []).flatMap(
    ({ area }) => area ?? [],
  );
  const isOnLand = ([lon, lat]: Position): boolean =>
    land.some((area) => holds(area, { lat, lon }));
  const vectors = airports.map(({ point, retired }) => (retired ? null : vectorOf(point)));
  const sides = new Set<number>();
  const lines = vectors.flatMap((own, i) => {
    if (!own) return [];
    let cell: Corner[] = [
      [-2, -2],
      [2, -2],
      [2, 2],
      [-2, 2],
    ].map(([x = 0, y = 0]) => ({ x, y, beside: null }));
    vectors.forEach((other, j) => {
      if (i === j || !other) return;
      const apart = own.map((one, k) => one - (other[k] ?? 0)) as Vector;
      const [a, b, c] = [dot(apart, right), dot(apart, ahead), dot(apart, up)];
      cell = cut(cell, ({ x, y }) => a * x + b * y + c, j);
    });
    return cell.flatMap((from, k): Position[][] => {
      const to = cell[(k + 1) % cell.length];
      const { beside } = from;
      if (!to || beside === null || beside < i) return [];
      const [start, end] = [positionOf(from.x, from.y), positionOf(to.x, to.y)];
      const pieces = Math.ceil(kmToPoint({ lat: start[1], lon: start[0] }, end) / PIECE_KM);
      const along = Array.from({ length: pieces + 1 }, (_, n) => {
        const part = n / Math.max(pieces, 1);
        return positionOf(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part);
      });
      const parts: Position[][] = [[]];
      for (const at of along) {
        if (isOnLand(at)) parts.at(-1)?.push(at);
        else if (parts.at(-1)?.length !== 0) parts.push([]);
      }
      const onLand = parts.filter((line) => line.length > 1);
      if (onLand.length > 0) sides.add(i).add(beside);
      return onLand;
    });
  });
  return { lines, sides };
}

/** What is left of a cell where `side` is not under 0. */
function cut(cell: Corner[], side: (corner: Corner) => number, beside: number): Corner[] {
  return cell.flatMap((from, i): Corner[] => {
    const to = cell[(i + 1) % cell.length] ?? from;
    const [a, b] = [side(from), side(to)];
    const part = a / (a - b);
    const between = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
    if (a >= 0) return b >= 0 ? [from] : [from, { ...between, beside }];
    return b >= 0 ? [{ ...between, beside: from.beside }] : [];
  });
}

function vectorOf([lon, lat]: Position): Vector {
  const across = Math.cos(lat * RADIANS);
  return [
    across * Math.cos(lon * RADIANS),
    across * Math.sin(lon * RADIANS),
    Math.sin(lat * RADIANS),
  ];
}
const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How far outside a region of a level one still carries it, km: in its country, and in another. */
export function reachesOf(
  level: Level,
  { file }: Country,
  defaults: Defaults,
): { near: number; abroad: number; radius: number; beside: number } {
  const kmBy = (kind: 'near' | 'radius' | 'beside'): number => {
    const rule = level.join?.find((one) => one.rule === kind);
    return rule && 'km' in rule ? kmOf(rule.km, file, defaults) : 0;
  };
  const near = kmBy('near');
  const border = file.abroad.levels.includes(level.id) ? kmOf(file.abroad.km, file, defaults) : 0;
  return {
    near,
    abroad: near > 0 ? Math.min(near, border) : border,
    radius: kmBy('radius'),
    beside: kmBy('beside'),
  };
}

/** How many squares there are along the longer side. */
const SQUARES = 90;

/** Where a repeater outside a region carries it too, by the rules of its level; or nothing. */
export function carriedAround(
  { zone, level: id, ...region }: Region,
  country: Country,
  { defaults }: Site,
): Shapes {
  const level = country.file.levels.find((one) => one.id === id);
  const drawn = (geometries: ReturnType<typeof withOutline>): Shapes => ({
    type: 'FeatureCollection',
    features: geometries.map((geometry) => ({
      type: 'Feature',
      properties: {
        ...{ name: region.name, side: 'near', ground: true },
        kind: geometry.type === 'MultiPolygon' ? 'area' : 'line',
      },
      geometry,
    })),
  });
  if (!level || !zone || !('level' in zone)) return drawn([]);
  const { near, abroad, beside } = reachesOf(level, country, defaults);
  if (beside > 0) return drawn(withOutline(besideOf(zone, level, country, beside)));
  // One that only others across a border carry is told in words: most of its rim would be sea.
  if (near === 0) return drawn([]);

  const boxes = [...zone.ground].flatMap(({ area }) => (area ? [area.box] : []));
  const south = Math.min(...boxes.map((box) => box[1]));
  const north = Math.max(...boxes.map((box) => box[3]));
  const lat = (near * 1.2) / kmToPoint({ lat: 0, lon: 0 }, [0, 1]);
  const lon = lat / Math.cos(Math.min(Math.abs(north), Math.abs(north + lat), 85) * RADIANS);
  const west = Math.min(...boxes.map((box) => box[0])) - lon;
  const east = Math.max(...boxes.map((box) => box[2])) + lon;
  const [low, high] = [south - lat, north + lat];
  const shrink = Math.cos(((low + high) / 2) * RADIANS);
  const step = Math.max((east - west) * shrink, high - low) / SQUARES;
  const columns = Math.ceil(((east - west) * shrink) / step) + 1;
  const rows = Math.ceil((high - low) / step) + 1;
  const at = (x: number, y: number): Position => [west + (x * step) / shrink, low + y * step];
  /** Under 1 where it is carried. */
  const values = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: columns }, (_, x) => {
      const [here, up] = at(x, y);
      const place: Place = { lat: up, lon: here };
      const km = kmToZone(place, zone, near * 1.3);
      if (km === 0 || km === Infinity) return km === 0 ? 0 : 1.3;
      const limit = near === abroad || holds(country.territory, place) ? near : abroad;
      return limit === 0 ? 1.3 : Math.min(km / limit, 1.3);
    }),
  );
  const rings = ringsUnder(values).map((ring) => ring.map(([x, y]) => at(x, y)));
  return drawn(withOutline(rings.map((ring) => [ring])));
}

/** The areas from which a group of others is carried, as they are close to one of its own. */
function besideOf(zone: Zone, level: Level, country: Country, limit: number): Position[][][] {
  const rule = level.join?.find((one) => one.rule === 'beside');
  if (rule?.rule !== 'beside') return [];
  const members = [...zone.members].filter((member) => member.level === rule.of);
  return (country.zones.get(rule.of) ?? []).flatMap((area) => {
    const isIn = members.some((one) => one === area || (area.beside.get(one) ?? Infinity) <= limit);
    return isIn ? (area.area?.polygons ?? []) : [];
  });
}

/** The outer lines round where the values on a grid are under 1, by marching squares. */
export function ringsUnder(values: number[][]): Position[][] {
  const next = new Map<string, { at: Position; to: Position }>();
  const put = (at: Position, to: Position): void => {
    next.set(String(at), { at, to });
  };
  for (let y = 0; y + 1 < values.length; y++) {
    for (let x = 0; x + 1 < (values[0]?.length ?? 0); x++) {
      // Round the square, with what is under on the left.
      const corners: [number, number][] = [
        [x, y],
        [x + 1, y],
        [x + 1, y + 1],
        [x, y + 1],
      ];
      const crossings = corners.flatMap(([ax, ay], i) => {
        const [bx, by] = corners[(i + 1) % 4] ?? [ax, ay];
        const [a, b] = [values[ay]?.[ax] ?? 2, values[by]?.[bx] ?? 2];
        if (a < 1 === b < 1) return [];
        // The same whichever square asks.
        const isTurned = ax > bx || ay > by;
        const [p, q, fx, fy, tx, ty] = isTurned ? [b, a, bx, by, ax, ay] : [a, b, ax, ay, bx, by];
        const part = (1 - p) / (q - p);
        const at: Position = [fx + (tx - fx) * part, fy + (ty - fy) * part];
        return [{ at, isLeaving: a < 1 }];
      });
      crossings.forEach(({ at, isLeaving }, i) => {
        const to = crossings[(i + 1) % crossings.length];
        if (isLeaving && to) put(at, to.at);
      });
    }
  }
  const rings: Position[][] = [];
  while (next.size > 0) {
    const [start] = next.keys();
    const ring: Position[] = [];
    for (let key = start; key !== undefined;) {
      const step = next.get(key);
      if (!step) break;
      next.delete(key);
      ring.push(step.at);
      key = String(step.to);
    }
    // One that runs the other way round is a hole.
    if (ring.length > 2 && turning(ring) > 0) rings.push(ring);
  }
  return rings;
}

/** Over 0 where a ring runs against the clock. */
function turning(ring: Position[]): number {
  return ring.reduce((sum, [ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length] ?? [ax, ay];
    return sum + ax * by - bx * ay;
  }, 0);
}
