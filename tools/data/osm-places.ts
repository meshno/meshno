// Towns, villages and districts from OpenStreetMap, for the search (chapter 02) and for names.
import { readOsm, type Source, type Tags } from './osm.ts';
import { round as roundPoint, type Point } from './planar.ts';
import { round, type Place } from './points-places.ts';

const RANKS = new Map([
  ['city', 0],
  ['town', 1],
  ['village', 2],
  ['suburb', 3],
  ['quarter', 3],
  ['neighbourhood', 4],
]);

/** The places that are in an area, with its code. Those drawn as areas are left out. */
export function readPlaces(
  source: Source,
  languages: string[],
  areaAt: (point: Point) => string,
): Place[] {
  const places: Place[] = [];
  readOsm(source, {
    node: ({ lon, lat, tags }) => {
      const rank = RANKS.get(tags.get('place') ?? '');
      const names = namesOf(tags, languages);
      if (rank === undefined || names.length === 0) return;
      const area = areaAt(roundPoint(lon, lat));
      if (area === '') return;
      places.push({ names, rank, point: [round(lon), round(lat)], kommuner: [area] });
    },
  });
  return places;
}

/** The name, and that in each of the languages. What has no name has no other either. */
export function namesOf(tags: Tags, languages: string[]): string[] {
  const name = tags.get('name')?.trim();
  if (!name) return [];
  const others = languages.map((language) => tags.get(`name:${language}`)?.trim() ?? '');
  return [...new Set([name, ...others])].filter((text) => text !== '');
}
