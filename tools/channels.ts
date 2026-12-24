// Channel names made when the site is built (CHAN-20 to CHAN-31).
import { regionName, type Country, type Letters, type Zone } from '../src/domain/country';
import type { Site } from '../src/domain/regions';
import { bytesOf } from '../src/domain/settings';

/** The firmware's channel name holds 31 bytes and its end (CHAN-27). */
const MOST_BYTES = 31;

/** A region of an `every` level. */
interface Candidate {
  region: string;
  zone: Zone;
  country: Country;
  /** Lower ranks first (CHAN-26). */
  rank: [number, number];
}

export interface Made {
  names: Record<string, string>;
  /** Region to the region whose channel serves it (CHAN-23, CHAN-24). */
  served: Record<string, string>;
}

/** CHAN-30. */
export function spell(text: string, letters: Letters = {}): string {
  return text
    .toLowerCase()
    .replace(/./gu, (letter) => letters[letter] ?? letter)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The names of every region of an `every` level, keeping those recorded (CHAN-28). */
export function makeChannelNames(
  { countries, defaults }: Site,
  recorded: Record<string, string>,
): Made {
  const letters = defaults.channels.letters ?? {};
  const spelt = (text: string): string => spell(text, letters);
  const taken = new Set<string>();
  const listed = new Set<string>();
  for (const { file } of countries) {
    for (const channel of file.channels) {
      if ('name' in channel) taken.add(channel.name);
      if ('region' in channel && channel.region) listed.add(channel.region);
    }
  }
  const all = countries.flatMap((country) => candidatesOf(country, listed));
  const served = servedOf(all, spelt);
  const open = all.filter(({ region }) => !served.has(region));
  const names = new Map<Candidate, string>();
  const byRegion = new Map(open.map((candidate) => [candidate.region, candidate]));
  // One that a country lists now is that channel's (CHAN-22).
  const pairs = Object.entries(recorded).filter(([, name]) => !taken.has(name));
  for (const [, name] of pairs) taken.add(name);
  // A region's own first, then those passed on: the order of the file decides nothing.
  for (const isOwn of [true, false]) {
    for (const [region, name] of pairs) {
      if (byRegion.has(region) !== isOwn) continue;
      const heir = byRegion.get(served.get(region) ?? region);
      if (heir && !names.has(heir) && ![...names.values()].includes(name)) names.set(heir, name);
    }
  }
  for (const round of ROUNDS) {
    const wanted = new Map<string, Candidate[]>();
    for (const candidate of open) {
      if (names.has(candidate)) continue;
      const name = spelt(round(candidate));
      if (name === '' || bytesOf(name) + 1 > MOST_BYTES || taken.has(name)) continue;
      wanted.set(name, [...(wanted.get(name) ?? []), candidate]);
    }
    for (const [name, wanting] of wanted) {
      taken.add(name);
      const first = firstOf(wanting);
      if (first) names.set(first, name);
    }
  }
  const sorted = <T>(pairs: [string, T][]): Record<string, T> =>
    Object.fromEntries(pairs.sort(([a], [b]) => (a < b ? -1 : 1)));
  return {
    names: sorted([...names].map(([{ region }, name]) => [region, name])),
    served: sorted([...served]),
  };
}

function candidatesOf(country: Country, listed: Set<string>): Candidate[] {
  const { file, zones } = country;
  return file.channels.flatMap((channel) => {
    if (!('every' in channel)) return [];
    const at = file.levels.findIndex(({ id }) => id === channel.every);
    const level = file.levels[at];
    if (!level) return [];
    return (zones.get(level.id) ?? []).flatMap((zone): Candidate[] => {
      const region = regionName(level, zone.code);
      if (region === null || listed.has(region)) return [];
      return [{ region, zone, country, rank: [channel.prefer ? 0 : 1, at] }];
    });
  });
}

const isEvery = ({ file }: Country, level: string): boolean =>
  file.channels.some((channel) => 'every' in channel && channel.every === level);

function regionOf({ file }: Country, zone: Zone): string | null {
  const level = file.levels.find(({ id }) => id === zone.level);
  return level ? regionName(level, zone.code) : null;
}

/** The group on the nearest broader `every` level that has no points; none if it has several. */
function nearestAbove(country: Country, zone: Zone): Zone | null {
  const order = country.file.levels.map(({ id }) => id);
  const above = [...zone.groups].filter(
    (group) =>
      !group.point &&
      isEvery(country, group.level) &&
      order.indexOf(group.level) < order.indexOf(zone.level),
  );
  const nearest = Math.max(...above.map(({ level }) => order.indexOf(level)));
  const there = above.filter(({ level }) => order.indexOf(level) === nearest);
  return there.length === 1 ? (there[0] ?? null) : null;
}

/** CHAN-23, then CHAN-24, each region to the one at the end of the chain. */
function servedOf(all: Candidate[], spelt: (text: string) => string): Map<string, string> {
  const points = new Map<string, string>();
  const groups: [string, string][] = [];
  for (const { region, zone, country } of all) {
    const same = (group: Zone): boolean => spelt(group.name) === spelt(zone.name);
    const named = [...zone.groups].filter(
      (group) => group.point && isEvery(country, group.level) && same(group),
    );
    const [point] = named;
    const byPoint = zone.area && named.length === 1 && point ? regionOf(country, point) : null;
    if (byPoint) points.set(region, byPoint);
    const group = nearestAbove(country, zone);
    const alone =
      group && [...group.members].every((one) => one === zone || one.level !== zone.level);
    const byGroup = group && alone && same(group) ? regionOf(country, group) : null;
    if (byGroup) groups.push([region, byGroup]);
  }
  const served = new Map<string, string>();
  // A point that serves a zone serves its group too.
  for (const [region, group] of groups) {
    const point = points.get(region);
    if (point) served.set(group, point);
  }
  for (const [region, point] of points) served.set(region, point);
  for (const [region, group] of groups) if (!served.has(region)) served.set(region, group);
  const endOf = (region: string): string => {
    const seen = new Set([region]);
    for (let at = region; ;) {
      const next = served.get(at);
      if (next === undefined || seen.has(next)) return at;
      seen.add(next);
      at = next;
    }
  };
  return new Map(
    [...served.keys()]
      .map((region): [string, string] => [region, endOf(region)])
      .filter(([region, end]) => region !== end),
  );
}

type Round = (candidate: Candidate) => string;

/** CHAN-25. */
const ROUNDS: Round[] = [
  ({ zone }) => zone.name,
  ({ zone, country }) => {
    const level = country.file.levels.find(({ id }) => id === zone.level);
    const word = level?.label[country.file.languages[0] ?? 'en'] ?? level?.label.en ?? '';
    return zone.full ?? `${zone.name} ${word}`;
  },
  ({ zone, country }) => {
    const above = nearestAbove(country, zone);
    return above ? `${zone.name} ${above.name}` : '';
  },
  ({ zone, country }) => `${zone.name} ${country.file.id}`,
  ({ region }) => region,
];

/** The one that ranks first, or none between equals (CHAN-26). */
function firstOf(wanting: Candidate[]): Candidate | null {
  const key = ({ rank: [prefer, at] }: Candidate): number => prefer * 1000 + at;
  const best = Math.min(...wanting.map(key));
  const firsts = wanting.filter((candidate) => key(candidate) === best);
  return firsts.length === 1 ? (firsts[0] ?? null) : null;
}
