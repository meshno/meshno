/** Longitude, then latitude, in degrees, as in the data files. */
export type Position = [number, number];
/** West, south, east, north. */
export type Box = [number, number, number, number];
/** Polygons, each an outer ring and its holes. */
export type Polygons = Position[][][];

export interface Place {
  lat: number;
  lon: number;
}

export interface Area {
  box: Box;
  polygons: Polygons;
}

const EARTH_RADIUS_KM = 6371.0088;
const RADIANS = Math.PI / 180;
const KM_PER_DEGREE = EARTH_RADIUS_KM * RADIANS;

export function makeArea(polygons: Polygons): Area {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of polygons.flat(2)) {
    box[0] = Math.min(box[0], lon);
    box[1] = Math.min(box[1], lat);
    box[2] = Math.max(box[2], lon);
    box[3] = Math.max(box[3], lat);
  }
  return { box, polygons };
}

export function kmToPoint(place: Place, [lon, lat]: Position): number {
  const sinLat = Math.sin(((lat - place.lat) * RADIANS) / 2);
  const sinLon = Math.sin(((lon - place.lon) * RADIANS) / 2);
  const a = sinLat ** 2 + Math.cos(place.lat * RADIANS) * Math.cos(lat * RADIANS) * sinLon ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Infinity if the area is further away than `limit`. */
export function kmToArea(place: Place, area: Area, limit = Infinity): number {
  if (holds(area, place)) return 0;
  let nearest = Infinity;
  for (const turned of turns(place)) {
    const reach = Math.min(limit, nearest);
    if (kmToBoxHere(turned, area.box) > reach) continue;
    for (const ring of area.polygons.flat()) nearest = Math.min(nearest, kmToRing(turned, ring));
  }
  return nearest <= limit ? nearest : Infinity;
}

export function kmToBox(place: Place, box: Box): number {
  return Math.min(...turns(place).map((turned) => kmToBoxHere(turned, box)));
}

export function holds(area: Area, place: Place): boolean {
  return turns(place).some(
    (turned) =>
      kmToBoxHere(turned, area.box) === 0 &&
      area.polygons.some((rings) => isInRings(turned, rings)),
  );
}

/** The same place once around the globe each way, as an area may run past longitude 180. */
function turns({ lat, lon }: Place): Place[] {
  return [lon, lon - 360, lon + 360].map((turned) => ({ lat, lon: turned }));
}

/** Never more than the distance to what is in the box. */
function kmToBoxHere(place: Place, [west, south, east, north]: Box): number {
  const lon = Math.max(west - place.lon, 0, place.lon - east);
  const lat = Math.max(south - place.lat, 0, place.lat - north);
  return Math.hypot(lon * Math.cos(place.lat * RADIANS), lat) * KM_PER_DEGREE;
}

/** Even-odd, so that a place in a hole is out. */
function isInRings({ lat, lon }: Place, rings: Position[][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (const [[lonA, latA], [lonB, latB]] of edges(ring)) {
      const crosses = latA > lat !== latB > lat;
      if (crosses && lon < lonA + ((lat - latA) / (latB - latA)) * (lonB - lonA)) inside = !inside;
    }
  }
  return inside;
}

/** The point of an area's edge nearest to a place outside it (MAP-24). */
export function nearestOn(place: Place, area: Area): Position | null {
  let nearest: { at: Position; km: number } | null = null;
  for (const ring of area.polygons.flat()) {
    const here = closestOnRing(place, ring);
    if (here && (!nearest || here.km < nearest.km)) nearest = here;
  }
  return nearest?.at ?? null;
}

function kmToRing(place: Place, ring: Position[]): number {
  return closestOnRing(place, ring)?.km ?? Infinity;
}

function closestOnRing(place: Place, ring: Position[]): { at: Position; km: number } | null {
  const scale = Math.cos(place.lat * RADIANS);
  let nearest: { at: Position; km: number } | null = null;
  for (const [a, b] of edges(ring)) {
    const x = (a[0] - place.lon) * scale;
    const y = a[1] - place.lat;
    const dx = (b[0] - a[0]) * scale;
    const dy = b[1] - a[1];
    const length = dx ** 2 + dy ** 2;
    const along = length === 0 ? 0 : Math.min(1, Math.max(0, -(x * dx + y * dy) / length));
    const km = Math.hypot(x + along * dx, y + along * dy) * KM_PER_DEGREE;
    if (!nearest || km < nearest.km) {
      nearest = { at: [a[0] + along * (b[0] - a[0]), a[1] + along * (b[1] - a[1])], km };
    }
  }
  return nearest;
}

function* edges(ring: Position[]): Generator<[Position, Position]> {
  let before = ring.at(-1);
  for (const position of ring) {
    if (before) yield [before, position];
    before = position;
  }
}
