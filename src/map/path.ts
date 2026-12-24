// The path from the companion to a repeater, as the map and the strip show it (chapter 10, "The
// path to a repeater"). Only what the companion has: drawing it sends nothing (MAP-55).
import { contactsByHash, type Contact, type Hex } from '../domain/companion';
import { kmToPoint, type Place, type Position } from '../domain/geo';

/** What the map draws of the path, as GeoJSON. */
export interface PathShapes {
  type: 'FeatureCollection';
  features: (
    | {
        type: 'Feature';
        properties: { kind: Stop['kind']; name: string; isPlace: boolean };
        geometry: { type: 'Point'; coordinates: Position };
      }
    | {
        type: 'Feature';
        /** A leg between two stops, or across a gap; its length, km, as written. */
        properties: { kind: 'leg' | 'gap'; km: string };
        geometry: { type: 'LineString'; coordinates: Position[] };
      }
    | {
        type: 'Feature';
        /** A leg's length, at its middle: once, where a line's label would come in each tile. */
        properties: { kind: 'km'; km: string };
        geometry: { type: 'Point'; coordinates: Position };
      }
  )[];
}

export type Stop =
  | { kind: 'companion'; at: Place }
  | {
      kind: 'hop';
      hash: Hex;
      /** Every contact the hash matches; one alone with a position is drawn (MAP-51). */
      names: string[];
      at: Place | null;
    }
  /** At its own position, or at the place the user gave, marked as that (MAP-53). */
  | { kind: 'repeater'; name: string; at: Place | null; isPlace: boolean };

/** The companion if it has a position, each hop in order, then the repeater (MAP-49 to MAP-53). */
export function stopsOf({
  companionAt,
  repeater,
  contacts,
  place,
}: {
  companionAt: Place | null;
  repeater: Contact;
  contacts: readonly Contact[];
  place: Place | null;
}): Stop[] {
  const hops = repeater.path === 'unknown' ? [] : repeater.path;
  return [
    ...(companionAt ? [{ kind: 'companion' as const, at: companionAt }] : []),
    ...hops.map((hash): Stop => {
      const matched = contactsByHash(hash, contacts);
      const [only] = matched;
      return {
        kind: 'hop',
        hash,
        names: matched.map(({ name }) => name),
        at: matched.length === 1 && only?.at ? only.at : null,
      };
    }),
    {
      kind: 'repeater',
      name: repeater.name,
      at: repeater.at ?? place,
      isPlace: repeater.at === null && place !== null,
    },
  ];
}

/** Straight, between two positions from adverts, km. */
export const kmBetween = (a: Place, b: Place): number => kmToPoint(a, [b.lon, b.lat]);

const positionOf = ({ lon, lat }: Place): Position => [lon, lat];

/** Written to a tenth of a km below 10 km, else whole. */
export const kmText = (km: number): string => (km < 10 ? km.toFixed(1) : km.toFixed(0));

/**
 * Points for the stops that have a position, and a line between each two in order: whole where
 * nothing is missing between them, dashed across a gap (MAP-50, MAP-51, MAP-12).
 */
export function featuresOf(stops: readonly Stop[], labelOf: (stop: Stop) => string): PathShapes {
  const known = stops.flatMap((stop, i) => (stop.at ? [{ stop, i, at: stop.at }] : []));
  const features: PathShapes['features'] = [];
  known.forEach(({ i, at }, n) => {
    const from = known[n - 1];
    if (!from) return;
    const km = kmText(kmBetween(from.at, at));
    features.push(
      {
        type: 'Feature',
        properties: { kind: i - from.i > 1 ? 'gap' : 'leg', km },
        geometry: { type: 'LineString', coordinates: [positionOf(from.at), positionOf(at)] },
      },
      {
        type: 'Feature',
        properties: { kind: 'km', km },
        geometry: {
          type: 'Point',
          coordinates: [(from.at.lon + at.lon) / 2, (from.at.lat + at.lat) / 2],
        },
      },
    );
  });
  for (const { stop, at } of known) {
    features.push({
      type: 'Feature',
      properties: {
        kind: stop.kind,
        name: labelOf(stop),
        isPlace: stop.kind === 'repeater' && stop.isPlace,
      },
      geometry: { type: 'Point', coordinates: positionOf(at) },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** West, south, east, north of these places; null without any. */
export function boundsOfPlaces(places: readonly Place[]): [number, number, number, number] | null {
  if (places.length === 0) return null;
  const lons = places.map(({ lon }) => lon);
  const lats = places.map(({ lat }) => lat);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

/** As the map and the strip name a stop: a hop that several contacts match is not guessed (MAP-51). */
export function labelOf(
  stop: Stop,
  t: { you: string; atPlace: (name: string) => string; unsure: (hash: string) => string },
): string {
  if (stop.kind === 'companion') return t.you;
  if (stop.kind === 'repeater') return stop.isPlace ? t.atPlace(stop.name) : stop.name;
  return stop.names.length === 1 ? (stop.names[0] ?? stop.hash) : t.unsure(stop.hash);
}

/** Where along a line its part from 0 to 1 is, each leg counted by its length. */
export function along(line: Position[], part: number): Position {
  const legs = line.slice(1).map((to, i) => {
    const from = line[i] ?? to;
    return Math.hypot(to[0] - from[0], to[1] - from[1]);
  });
  let left = part * legs.reduce((sum, leg) => sum + leg, 0);
  for (const [i, leg] of legs.entries()) {
    const from = line[i];
    const to = line[i + 1];
    if (!from || !to) break;
    if (left <= leg || i === legs.length - 1) {
      const t = leg === 0 ? 1 : Math.min(left / leg, 1);
      return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    }
    left -= leg;
  }
  return line[0] ?? [0, 0];
}
