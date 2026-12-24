import { kmToPoint, type Position } from '../../src/domain/geo.ts';

/** A place of the register (SSR) that the list may hold. */
export interface Place {
  /** The first is shown, the others find it too (ZONE-83). */
  names: string[];
  rank: number;
  point: Position;
  kommuner: string[];
}

/** `[name, rank, lon, lat, ...other names]`, as in `places.json`. */
export type Row = [string, number, number, number, ...string[]];

/** CTRY-81. */
const RANKS = new Map([
  ['by', 0],
  ['tettsted', 1],
  ['tettbebyggelse', 2],
  ['bygdelagBygd', 2],
  ['bydel', 3],
  ['tettsteddel', 3],
  ['boligfelt', 4],
]);

/** Without `historisk`. */
const NAME_STATUSES = ['hovednavn', 'sidenavn', 'undernavn'];
/** Official ones. Left out: historical, proposed, not assessed, private, international. */
const SPELLING_STATUSES = ['vedtatt', 'godkjent', 'vedtattNavneledd'];

/** Places of one name this near each other are one. */
const SAME_PLACE_KM = 2;

/** The register's file holds a million features, so it is read as a stream. */
export async function* featuresOf(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  let rest = '';
  for await (const chunk of chunks) {
    const parts = (rest + chunk).split('</gml:featureMember>');
    rest = parts.pop() ?? '';
    yield* parts;
  }
}

/** Null for what the list does not hold: another kind, another country, no official name. */
export function readPlace(feature: string, current: ReadonlySet<string>): Place | null {
  const rank = RANKS.get(textOf(feature, 'navneobjekttype') ?? '');
  if (rank === undefined) return null;
  const kommuner = textsOf(feature, 'app:kommunenummer').filter((code) => current.has(code));
  const names = officialNames(feature);
  if (kommuner.length === 0 || names.length === 0) return null;
  return { names, rank, point: pointOf(feature), kommuner };
}

/**
 * The Norwegian ones first, and of them the main name before the others. Else in the register's
 * order, which has the spelling it prefers first.
 */
function officialNames(feature: string): string[] {
  const found = textsOf(feature, 'app:Stedsnavn')
    .filter((name) => textOf(name, 'offentligBruk') === 'true')
    .flatMap((name) =>
      textsOf(name, 'app:Skrivemåte').map((spelling) => ({
        text: decode(textOf(spelling, 'komplettskrivemåte') ?? ''),
        foreign: Number(textOf(name, 'språk') !== 'norsk'),
        name: NAME_STATUSES.indexOf(textOf(name, 'navnestatus') ?? ''),
        spelling: SPELLING_STATUSES.indexOf(textOf(spelling, 'skrivemåtestatus') ?? ''),
      })),
    )
    .filter(({ text, name, spelling }) => text !== '' && name >= 0 && spelling >= 0)
    .sort((a, b) => a.foreign - b.foreign || a.name - b.name || a.spelling - b.spelling)
    .map(({ text }) => text);
  // "Maudal, øvre" is how an index writes "Øvre Maudal".
  const plain = found.filter((text) => !text.includes(','));
  return [...new Set(plain.length > 0 ? plain : found)];
}

/** The first of its points is the register's own for it. The few with an area have their middle. */
function pointOf(feature: string): Position {
  const [point] = positionsOf(textsOf(feature, 'gml:pos')[0]);
  if (point) return point;
  const ring = positionsOf(textsOf(feature, 'gml:posList')[0]);
  if (ring.length === 0) throw new Error('a place without a position');
  const mean = (axis: 0 | 1): number =>
    round(ring.reduce((sum, position) => sum + position[axis], 0) / ring.length);
  return [mean(0), mean(1)];
}

/** Latitude comes first in the register. */
function positionsOf(text = ''): Position[] {
  const numbers = text.trim().split(/\s+/).map(Number);
  const positions: Position[] = [];
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    positions.push([round(numbers[i + 1] ?? NaN), round(numbers[i] ?? NaN)]);
  }
  return positions;
}

/** One with the same name at the same place is shown once (ZONE-85): the one of the best rank. */
export function shownOnce(places: Place[]): Place[] {
  const kept = new Map<string, Place[]>();
  for (const place of places.toSorted(inOrder)) {
    const [name = ''] = place.names;
    const namesakes = kept.get(name) ?? [];
    const same = namesakes.find(({ point }) => kmBetween(point, place.point) <= SAME_PLACE_KM);
    if (same) same.names = [...new Set([...same.names, ...place.names])];
    else kept.set(name, [...namesakes, { ...place }]);
  }
  return [...kept.values()].flat().sort(inOrder);
}

export function rowOf({ names: [name = '', ...others], rank, point: [lon, lat] }: Place): Row {
  return [name, rank, lon, lat, ...others];
}

/** Not by a language's alphabet, which may change with the version of Node. */
function inOrder(a: Place, b: Place): number {
  const [nameA = ''] = a.names;
  const [nameB = ''] = b.names;
  if (nameA !== nameB && a.rank === b.rank) return nameA < nameB ? -1 : 1;
  return a.rank - b.rank || a.point[0] - b.point[0] || a.point[1] - b.point[1];
}

export function kmBetween([lon, lat]: Position, to: Position): number {
  return kmToPoint({ lon, lat }, to);
}

export function round(degrees: number): number {
  return Math.round(degrees * 1e5) / 1e5;
}

/** The file is made by a program and is regular, so no XML parser is needed. */
function textsOf(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}>(.*?)</${tag}>`, 'gs'))].map(([, text = '']) => text);
}

function textOf(xml: string, tag: string): string | undefined {
  return textsOf(xml, `app:${tag}`)[0];
}

const ENTITIES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);

function decode(text: string): string {
  return text.replace(/&(\w+);/g, (whole, entity: string) => ENTITIES.get(entity) ?? whole).trim();
}
