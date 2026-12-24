import {
  kmOf,
  type Country,
  type Defaults,
  type Level,
  type ListedPlace,
  type NamingSource,
  type Text,
  type Zone,
} from './country';
import { kmToPoint, type Place } from './geo';
import { isNearer, kmToZone, type Location } from './regions';
import { bytesOf, hasControl, trimSpaces } from './settings';

/** A name, by the template of its country, and what is wrong with it. */
interface RepeaterName {
  name: string;
  problems: NameProblem[];
}

export type NameProblem = 'no place' | 'too long' | 'character' | 'control' | 'prefix';

/** In bytes (SET-51). */
export const NAME_BYTES = 23;
export const REFUSED = /[[\]\\:,?*]/;

/** What a place is called, the narrowest first (CTRY-40). */
export function describePlace({ country, home }: Location, levels: string[]): string[] {
  return levels.flatMap((id) => {
    const level = levelOf(country, id);
    const zone = level && zoneOn(level, home);
    return zone ? [zone.name] : [];
  });
}

export function placeName(location: Location): (string | Text)[] {
  const { file } = location.country;
  return [...describePlace(location, file.place.describe), file.names];
}

/** What more is said of a place, each with its level (CTRY-40). */
export function moreOf({ country, home }: Location): { level: Level; name: string }[] {
  return (country.file.place.show ?? []).flatMap((id) => {
    const level = levelOf(country, id);
    const zone = level && zoneOn(level, home);
    return level && zone ? [{ level, name: zone.name }] : [];
  });
}

/**
 * A whole name in the pieces of its template: `is` has the levels a code is of, none for what is
 * always there, and is null for the place part (CTRY-50).
 */
export function piecesOf(
  part: string,
  place: Place,
  location: Location,
): { text: string; is: string[] | null }[] {
  const { template, upperCase } = location.country.file.naming;
  return template
    .split(/(\{[^}]*\})/)
    .filter((piece) => piece !== '')
    .map((piece) => {
      if (piece === '{place}') return { text: upperCase ? part.toUpperCase() : part, is: null };
      const levels = /^\{(.*)\}$/.exec(piece)?.[1]?.split('|');
      return { text: levels ? codeOn(levels, place, location) : piece, is: levels ?? [] };
    });
}

/** What the template puts before the place part, with the codes of the place (CTRY-50). */
function filledStart(place: Place, location: Location): string {
  return location.country.file.naming.template
    .replace('{place}', '')
    .replace(/\{([^}]*)\}/g, (_, levels: string) => codeOn(levels.split('|'), place, location));
}

/** The same without what separates it from the place part (CTRY-52). */
export function nameStart(place: Place, location: Location): string {
  return filledStart(place, location).replace(/[\s\p{P}]+$/u, '');
}

/** The whole name, with the place part that the user or the country gives (SET-50 to SET-53). */
export function repeaterName(part: string, place: Place, location: Location): RepeaterName {
  const start = nameStart(place, location);
  const typed = oneSpace(part);
  if (typed === '') return { name: start, problems: ['no place'] };
  const text = location.country.file.naming.upperCase ? typed.toUpperCase() : typed;
  const name = oneSpace(filledStart(place, location) + text);
  return { name, problems: problemsOf(name, part, start) };
}

/**
 * The place part of a running repeater's name, by any supported country's template: what it puts
 * in front, with any codes, is taken off; a name that fits none is taken whole (CTRY-56). A name
 * the firmware ships with gives null, which is no place (CTRY-57): each build's ends in `Repeater`,
 * or is `repeater` (`simple_repeater/MyMesh.cpp:23`, `ADVERT_NAME` in `variants/`).
 */
export function partOf(name: string, templates: readonly string[]): string | null {
  const whole = oneSpace(name);
  if (/(^| )repeater$/i.test(whole)) return null;
  for (const template of templates) {
    const [front = '', back = ''] = template.split('{place}');
    const found = new RegExp(`^${pattern(front)}(.+?)${pattern(back)}$`, 'iu').exec(whole);
    const part = found?.[1]?.trim();
    if (part) return part;
  }
  return whole;
}

/** A template's text as itself, and each code as any run without a space. */
const pattern = (text: string): string =>
  text
    .split(/\{[^}]*\}/)
    .map((literal) => literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\S+?');

/** Without spaces at the ends, and several made one (SET-50); nothing else is dropped. */
const oneSpace = (text: string): string => trimSpaces(text).replace(/ +/g, ' ');

/** What is wrong with a name, as the firmware and an advert would have it. */
function problemsOf(name: string, part: string, start: string): NameProblem[] {
  const problems: [NameProblem, boolean][] = [
    ['too long', bytesOf(name) > NAME_BYTES],
    ['character', REFUSED.test(name)],
    ['control', hasControl(name)],
    ['prefix', start !== '' && trimSpaces(part).toUpperCase().startsWith(start.toUpperCase())],
  ];
  return problems.filter(([, is]) => is).map(([problem]) => problem);
}

/** The place part that the country suggests, or an empty one (CTRY-53). */
export function suggestPart(
  place: Place,
  location: Location,
  places: ListedPlace[],
  defaults: Defaults,
): string {
  const fits = (part: string): boolean => repeaterName(part, place, location).problems.length === 0;
  for (const source of location.country.file.naming.place) {
    const part = namesFrom(source, place, location, places, defaults).find(fits);
    if (part !== undefined) return part;
  }
  return '';
}

/** What heads the page of a place without a repeater (CTRY-60). */
export function headingOf(
  place: Place,
  location: Location,
  places: ListedPlace[],
  defaults: Defaults,
): string {
  for (const source of location.country.file.naming.heading) {
    const [name] = namesFrom(source, place, location, places, defaults);
    if (name !== undefined) return name;
  }
  return '';
}

/** The best first. */
function namesFrom(
  source: NamingSource,
  place: Place,
  location: Location,
  places: ListedPlace[],
  defaults: Defaults,
): string[] {
  const { country } = location;
  const zone = (id: string): Zone | null => {
    const level = levelOf(country, id);
    return level ? zoneNaming(level, place, location) : null;
  };
  if (source.from !== 'places') {
    const found = zone(source.from);
    if (!found) return [];
    const shared = (country.zones.get(source.from) ?? []).filter(
      ({ name }) => name === found.name,
    ).length;
    return source.unlessSharedBy && shared >= source.unlessSharedBy ? [] : [found.name];
  }
  const limit = source.km === undefined ? Infinity : kmOf(source.km, country.file, defaults);
  const taken = source.notNamed ? zone(source.notNamed) : null;
  const refused = taken ? [taken.name, ...taken.names] : [];
  return places
    .filter(([, rank]) => rank <= (source.maxRank ?? Infinity))
    .filter(([name, , , , ...others]) => ![name, ...others].some((one) => refused.includes(one)))
    .map(([name, , lon, lat]) => ({ name, km: kmToPoint(place, [lon, lat]) }))
    .filter(({ km }) => km <= limit)
    .sort((a, b) => a.km - b.km)
    .map(({ name }) => name);
}

function codeOn(levels: string[], place: Place, location: Location): string {
  for (const id of levels) {
    const level = levelOf(location.country, id);
    const zone = level && zoneNaming(level, place, location);
    if (zone) return zone.code;
  }
  return '';
}

/** The zone that names a place on a level (CTRY-40, CTRY-42). */
function zoneNaming(level: Level, place: Place, location: Location): Zone | null {
  const { country, home } = location;
  if (!level.one) return zoneOn(level, home);
  const all = country.zones.get(level.id) ?? [];
  const among = level.one.among === undefined ? null : levelOf(country, level.one.among);
  const around = among && zoneOn(among, home);
  const zones = among === null ? all : all.filter((zone) => around && zone.groups.has(around));
  let nearest: { zone: Zone; km: number } | null = null;
  for (const zone of zones) {
    const km = kmToZone(place, zone, nearest?.km ?? Infinity);
    if (isNearer(km, nearest?.km)) nearest = { zone, km };
  }
  return nearest?.zone ?? null;
}

/** The home area, or the group of it on a level. */
function zoneOn(level: Level, home: Zone): Zone | null {
  if (home.level === level.id) return home;
  return [...home.groups].find((group) => group.level === level.id) ?? null;
}

function levelOf(country: Country, id: string): Level | undefined {
  return country.file.levels.find((level) => level.id === id);
}
