// A region's area drawn small, beside its channel's code (CHAN-47).
import type { Place, Polygons, Position } from '../domain/geo';
import { boundsOf, type Shapes } from '../map/shapes';

export const WIDTH = 340;
export const HEIGHT = 300;
/** Room around the region, of its size. */
const ROOM = 0.25;
/** Corners nearer than this are one, px. */
const FINE = 0.75;

export interface Drawing {
  land: string;
  areas: string;
  lines: string;
  points: Position[];
  place: Position | null;
}

/** In view: the region, the place and room around them. Null where the region has no ground. */
export function drawingOf(shapes: Shapes, land: Polygons, place: Place | null): Drawing | null {
  const bounds = boundsOf(shapes);
  if (!bounds) return null;
  const [west, south, east, north] = place
    ? [
        Math.min(bounds[0], place.lon),
        Math.min(bounds[1], place.lat),
        Math.max(bounds[2], place.lon),
        Math.max(bounds[3], place.lat),
      ]
    : bounds;
  const across = Math.cos((((south + north) / 2) * Math.PI) / 180);
  // A point alone is shown with 10 km round it.
  const [wide, high] = [Math.max((east - west) * across, 0.1), Math.max(north - south, 0.1)];
  const scale = Math.min(WIDTH / (wide * (1 + 2 * ROOM)), HEIGHT / (high * (1 + 2 * ROOM)));
  const [middleLon, middleLat] = [(west + east) / 2, (south + north) / 2];
  const at = ([lon, lat]: Position): Position => [
    WIDTH / 2 + (lon - middleLon) * across * scale,
    HEIGHT / 2 - (lat - middleLat) * scale,
  ];
  const line = (positions: Position[], isClosed: boolean): string => {
    let path = '';
    let last: Position | null = null;
    for (const position of positions) {
      const [x, y] = at(position);
      if (last && Math.hypot(x - last[0], y - last[1]) < FINE) continue;
      path += `${last ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      last = [x, y];
    }
    return isClosed && path ? `${path}Z` : path;
  };
  const polygons = (all: Polygons): string =>
    all.flatMap((rings) => rings.map((ring) => line(ring, true))).join('');
  const drawing: Drawing = { land: polygons(land), areas: '', lines: '', points: [], place: null };
  for (const { geometry } of shapes.features) {
    if (geometry.type === 'MultiPolygon') drawing.areas += polygons(geometry.coordinates);
    else if (geometry.type === 'MultiLineString') {
      drawing.lines += geometry.coordinates.map((one) => line(one, false)).join('');
    } else drawing.points.push(at(geometry.coordinates));
  }
  drawing.place = place && at([place.lon, place.lat]);
  return drawing;
}
