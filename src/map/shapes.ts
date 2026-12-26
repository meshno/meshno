// What the map draws of regions, as GeoJSON (MAP-30 to MAP-33).
import type { Country } from '../domain/country';
import { kmToPoint, type Polygons, type Position } from '../domain/geo';
import { limitOf, type Limits, type Region, type Site } from '../domain/regions';
import type { Bounds } from './map';

/** Own, a neighbour, or of a country across the border (MAP-33). */
export type Side = 'own' | 'near' | 'across';
export type Geometry =
  | { type: 'MultiPolygon'; coordinates: Position[][][] }
  | { type: 'MultiLineString'; coordinates: Position[][] }
  | { type: 'Point'; coordinates: Position };
interface Feature {
  type: 'Feature';
  properties: {
    name: string;
    side: Side;
    /** As a tile does not tell for sure. */
    kind: 'area' | 'line' | 'point';
    /** It has ground of its own: no country or `always` region. */
    ground: boolean;
  };
  geometry: Geometry;
}
export interface Shapes {
  type: 'FeatureCollection';
  features: Feature[];
}

const CIRCLE_CORNERS = 96;

/**
 * An area with its outline, or a point, for every region that has ground, in the order of the list.
 * An `always` region is the ground of every country that has it: of those in `everywhere`, which are
 * more than the place needs.
 */
export function shapesOf(
  regions: Region[],
  site: Site,
  limits: Limits = {},
  everywhere: Country[] = site.countries,
): Shapes {
  const own = regions[0]?.country;
  const features = regions.flatMap((region): Feature[] =>
    geometriesOf(region, site, limits, everywhere).map((geometry) => ({
      type: 'Feature',
      properties: {
        name: region.name,
        side: sideOf(region, own),
        kind: kindOf(geometry),
        ground: region.zone !== null,
      },
      geometry,
    })),
  );
  return { type: 'FeatureCollection', features };
}

/** From a refused place to where the nearest country begins, with a point there (MAP-24). */
export function towardsOf(from: Position, to: Position): Shapes {
  const properties = { name: '', side: 'own', ground: true } as const;
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { ...properties, kind: 'line' },
        geometry: { type: 'MultiLineString', coordinates: [[from, to]] },
      },
      {
        type: 'Feature',
        properties: { ...properties, kind: 'point' },
        geometry: { type: 'Point', coordinates: to },
      },
    ],
  };
}

/** A limit's reach around the place, while it is changed (MAP-36). */
export function reachOf([lon, lat]: Position, km: number): Shapes {
  return {
    type: 'FeatureCollection',
    features:
      km > 0
        ? [
            {
              type: 'Feature',
              properties: { name: '', side: 'own', kind: 'line', ground: true },
              geometry: { type: 'MultiLineString', coordinates: circleAround([lon, lat], km) },
            },
          ]
        : [],
  };
}

export function oneOf({ features }: Shapes, name: string | null): Shapes {
  return {
    type: 'FeatureCollection',
    features: features.filter(({ properties }) => properties.name === name),
  };
}

export function sideOf(region: Region, own: string | undefined): Side {
  if (region.country !== own) return 'across';
  return region.why.kind === 'near' ? 'near' : 'own';
}

const KINDS = { MultiPolygon: 'area', MultiLineString: 'line', Point: 'point' } as const;
const kindOf = ({ type }: Geometry): Feature['properties']['kind'] => KINDS[type];

function geometriesOf(
  region: Region,
  site: Site,
  limits: Limits,
  everywhere: Country[],
): Geometry[] {
  const { zone, level } = region;
  if (level === 'always') {
    const having = everywhere.filter(({ file }) =>
      file.always.some((always) => always.region === region.name),
    );
    return withOutline(having.flatMap(({ territory }) => territory.polygons));
  }
  const country = site.countries.find(({ file }) => file.id === region.country);
  if (!zone) return country ? withOutline(country.territory.polygons) : [];
  if (!('level' in zone)) return [{ type: 'Point', coordinates: zone.point }];
  const areas = [...zone.ground].flatMap(({ area }) => area?.polygons ?? []);
  const radius = country && radiusOf(country, level, site, limits);
  const circle = zone.point && radius ? [circleAround(zone.point, radius)] : [];
  return withOutline([...areas, ...circle]);
}

export function withOutline(polygons: Polygons): Geometry[] {
  if (polygons.length === 0) return [];
  return [areaOf(polygons), { type: 'MultiLineString', coordinates: outlineOf(polygons) }];
}

/** The borders of areas together: one that two of them share is inside, and left out. */
export function outlineOf(polygons: Polygons): Position[][] {
  const rings = polygons.flat().map(closed);
  // One key for an edge either way round, worked out once: Europe's outline has many.
  const edge = (a: Position, b: Position): string => {
    const [one, other] = [String(a), String(b)];
    return one < other ? `${one} ${other}` : `${other} ${one}`;
  };
  const keys = rings.map((ring) => ring.slice(1).map((b, i) => edge(ring[i] ?? b, b)));
  const counts = new Map<string, number>();
  for (const key of keys.flat()) counts.set(key, (counts.get(key) ?? 0) + 1);
  return rings.flatMap((ring, r) => {
    const lines: Position[][] = [];
    let line: Position[] = [];
    ring.slice(1).forEach((b, i) => {
      const a = ring[i] ?? b;
      if (counts.get(keys[r]?.[i] ?? '') === 1) {
        if (line.length === 0) line.push(a);
        line.push(b);
      } else if (line.length > 0) {
        lines.push(line);
        line = [];
      }
    });
    return line.length > 0 ? [...lines, line] : lines;
  });
}

/** The limit of a level with a radius, as it is at the place. */
function radiusOf(country: Country, id: string, { defaults }: Site, limits: Limits): number | null {
  const level = country.file.levels.find((one) => one.id === id);
  const rule = level?.join?.find((one) => one.rule === 'radius');
  return level && rule?.rule === 'radius' ? limitOf(level, rule, country, defaults, limits) : null;
}

const areaOf = (polygons: Polygons): Geometry => ({
  type: 'MultiPolygon',
  coordinates: polygons.map((rings) => rings.map(closed)),
});

function closed(ring: Position[]): Position[] {
  const [first, last] = [ring[0], ring.at(-1)];
  return !first || String(first) === String(last) ? ring : [...ring, first];
}

/** A ring of places as far from a point. */
export function circleAround([lon, lat]: Position, km: number): Position[][] {
  const KM_PER_DEGREE = kmToPoint({ lat: 0, lon: 0 }, [0, 1]);
  const across = KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180);
  const ring = Array.from({ length: CIRCLE_CORNERS }, (_, i): Position => {
    const angle = (2 * Math.PI * i) / CIRCLE_CORNERS;
    return [lon + (km / across) * Math.cos(angle), lat + (km / KM_PER_DEGREE) * Math.sin(angle)];
  });
  return [closed(ring)];
}

/** West, south, east, north of what is drawn, or null. */
export function boundsOf({ features }: Shapes): [number, number, number, number] | null {
  const positions = features.flatMap(({ geometry }): Position[] =>
    geometry.type === 'Point'
      ? [geometry.coordinates]
      : geometry.type === 'MultiLineString'
        ? geometry.coordinates.flat()
        : geometry.coordinates.flat(2),
  );
  if (positions.length === 0) return null;
  const lons = positions.map(([lon]) => lon);
  const lats = positions.map(([, lat]) => lat);
  const least = (values: number[]): number => values.reduce((a, b) => Math.min(a, b));
  const most = (values: number[]): number => values.reduce((a, b) => Math.max(a, b));
  return [least(lons), least(lats), most(lons), most(lats)];
}

/** The box round some boxes. */
export const union = (boxes: readonly Bounds[]): Bounds => [
  Math.min(...boxes.map(([west]) => west)),
  Math.min(...boxes.map(([, south]) => south)),
  Math.max(...boxes.map(([, , east]) => east)),
  Math.max(...boxes.map(([, , , north]) => north)),
];
