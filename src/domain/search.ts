// Finding a place by what is typed (chapter 02, "Finding a place").
import type { Letters, ListedPlace } from './country';
import { kmToPoint, type Area, type Place, type Position } from './geo';

/** What can be found of a country: its listed places, and the zones of its searchable levels. */
export interface Searchable {
  country: string;
  places: ListedPlace[];
  zones: { level: string; code: string; name: string; names?: string[]; full?: string }[];
}

/** A place, with where it is, or a zone, whose area is loaded when it is chosen. */
export type Target = { kind: 'place'; at: Place } | { kind: 'zone'; level: string; code: string };

export interface Found {
  country: string;
  name: string;
  /** The name that matched, where it is another. */
  alias: string | null;
  target: Target;
  /** How many zones of a searchable level have this name, when it came up by name (ZONE-85). */
  count?: { level: string; n: number };
}

interface Entry extends Found {
  rank: number;
  /** Each name as it is compared, and as it is. */
  keys: { key: string; name: string }[];
  code: string | null;
}

export interface SearchIndex {
  entries: Entry[];
  fold: (text: string) => string;
}

/** Zones come after the places of the list, whose ranks are 0 to 4. */
const ZONE_RANK = 5;
/** Two of one name nearer than this are one place. */
const SAME_KM = 2;

export function makeIndex(countries: Searchable[], letters: Letters[]): SearchIndex {
  const fold = folder(letters);
  const keysOf = (names: string[]): Entry['keys'] =>
    names.map((name) => ({ key: fold(name), name }));
  const entries = countries.flatMap(({ country, places, zones }): Entry[] => [
    ...places.map(([name, rank, lon, lat, ...others]): Entry => ({
      country,
      name,
      alias: null,
      rank,
      code: null,
      target: { kind: 'place', at: { lat, lon } },
      keys: keysOf([name, ...others]),
    })),
    ...zones.map(({ level, code, name, names = [], full }): Entry => ({
      country,
      name,
      alias: null,
      rank: ZONE_RANK,
      code: fold(code),
      target: { kind: 'zone', level, code },
      keys: keysOf([name, ...names, ...(full ? [full] : []), code]),
    })),
  ]);
  return { entries, fold };
}

/** The best first, at most as many as asked for, and whether there are more (ZONE-81 to ZONE-86). */
export function search(
  { entries, fold }: SearchIndex,
  text: string,
  limit: number,
): { found: Found[]; more: boolean } {
  const query = fold(text);
  if (query === '') return { found: [], more: false };
  const matches = entries
    .flatMap((entry) => {
      const match = matchOf(entry, query);
      return match ? [match] : [];
    })
    .sort(
      (a, b) =>
        a.order - b.order ||
        a.entry.rank - b.entry.rank ||
        a.key.length - b.key.length ||
        (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    );
  // A zone found by its name is one row for all of that name, counted; a postcode stays one.
  const byName = ({ entry, name, order }: Match): boolean =>
    entry.target.kind === 'zone' && order !== WHOLE_CODE && !isCode(entry, name);
  const idOf = ({ country, name }: Entry): string => `${country}|${name}`;
  const counts = new Map<string, { level: string; n: number }>();
  for (const match of matches) {
    const { target } = match.entry;
    if (!byName(match) || target.kind !== 'zone') continue;
    const id = idOf(match.entry);
    counts.set(id, { level: target.level, n: (counts.get(id)?.n ?? 0) + 1 });
  }
  const placed = new Set(
    matches.filter(({ entry }) => entry.target.kind === 'place').map(({ entry }) => idOf(entry)),
  );
  const found: Found[] = [];
  const said = new Set<string>();
  for (const match of matches) {
    const { entry, name } = match;
    const { country, name: own, target } = entry;
    const id = idOf(entry);
    const isGroup = byName(match);
    // Its place takes the count, or the first zone of that name does.
    if (isGroup && (placed.has(id) || said.has(id))) continue;
    if (!isGroup && found.some((other) => isSame(other, entry))) continue;
    if (found.length === limit) return { found, more: true };
    if (isGroup) said.add(id);
    const count = target.kind === 'place' || isGroup ? counts.get(id) : undefined;
    found.push({
      country,
      name: own,
      alias: name === own || isCode(entry, name) ? null : name,
      target,
      ...(count ? { count } : {}),
    });
  }
  return { found, more: false };
}

const isCode = ({ target }: Entry, name: string): boolean =>
  target.kind === 'zone' && target.code === name;

/** A whole code first, then names that start so, then words in them. */
const [WHOLE_CODE, AT_START, AT_WORD] = [0, 1, 2];

interface Match {
  entry: Entry;
  key: string;
  name: string;
  order: number;
}

function matchOf(entry: Entry, query: string): Match | null {
  const { code } = entry;
  if (code !== null && (query === code || query.startsWith(`${code} `))) {
    return { entry, key: code, name: entry.name, order: WHOLE_CODE };
  }
  let best: Match | null = null;
  for (const { key, name } of entry.keys) {
    const order = key.startsWith(query) ? AT_START : key.includes(` ${query}`) ? AT_WORD : null;
    if (order !== null && (!best || order < best.order)) best = { entry, key, name, order };
  }
  return best;
}

/** Of the same name at the same place (ZONE-85). */
function isSame(one: Found, { name, target }: Entry): boolean {
  if (one.name !== name || one.target.kind !== 'place' || target.kind !== 'place') return false;
  return kmToPoint(one.target.at, [target.at.lon, target.at.lat]) < SAME_KM;
}

/**
 * In lower case, with the letters of the tables replaced, other accents removed, and what is no letter
 * or digit as a space (ZONE-82). The longest of the table's texts first, as `aa` before `a`.
 */
function folder(letters: Letters[]): (text: string) => string {
  const table = new Map(letters.flatMap((list) => Object.entries(list)));
  const texts = [...table.keys()].sort((a, b) => b.length - a.length);
  const any = texts.length > 0 ? new RegExp(texts.map(escaped).join('|'), 'gu') : null;
  return (text) => {
    const lower = text.normalize('NFC').toLowerCase();
    const replaced = any ? lower.replace(any, (found) => table.get(found) ?? found) : lower;
    return replaced
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  };
}

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');

/** A coordinate, latitude first, or null (ZONE-87). */
export function coordinateOf(text: string): Place | null {
  const NUMBER = String.raw`([-−]?\d{1,3}(?:[.,]\d+)?)\s*°?`;
  const match = new RegExp(String.raw`^\s*${NUMBER}(?:\s*[,;]\s*|\s+)${NUMBER}\s*$`).exec(text);
  if (!match) return null;
  const [lat = NaN, lon = NaN] = match
    .slice(1)
    .map((part) => Number(part.replace('−', '-').replace(',', '.')));
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** A place in an area: in the middle of the widest part of it, halfway up its largest ring. */
export function placeIn({ polygons }: Area): Place | null {
  const largest = polygons
    .map((rings) => ({ rings, size: heightOf(rings[0] ?? []) }))
    .sort((a, b) => b.size - a.size)[0];
  const outer = largest?.rings[0];
  if (!largest || !outer || largest.size === 0) return null;
  const lats = outer.map(([, lat]) => lat);
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2 + 1e-7;
  const crossings = largest.rings.flatMap((ring) => crossingsAt(ring, lat)).sort((a, b) => a - b);
  let widest: [number, number] = [0, 0];
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const [west = 0, east = 0] = crossings.slice(i, i + 2);
    if (east - west > widest[1] - widest[0]) widest = [west, east];
  }
  const lon = (widest[0] + widest[1]) / 2;
  return { lat, lon: lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon };
}

function heightOf(ring: Position[]): number {
  const lats = ring.map(([, lat]) => lat);
  return lats.length === 0 ? 0 : Math.max(...lats) - Math.min(...lats);
}

/** Where a ring is crossed by a line from west to east. */
function crossingsAt(ring: Position[], lat: number): number[] {
  return ring.flatMap(([lonB, latB], i) => {
    const [lonA, latA] = ring.at(i - 1) ?? [lonB, latB];
    if (latA > lat === latB > lat) return [];
    return [lonA + ((lat - latA) / (latB - latA)) * (lonB - lonA)];
  });
}
