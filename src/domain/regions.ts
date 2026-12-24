import {
  kmOf,
  regionName,
  type Airport,
  type Country,
  type Defaults,
  type IndexEntry,
  type Level,
  type LimitRule,
  type Rule,
  type Text,
  type Zone,
} from './country';
import { holds, kmToArea, kmToBox, kmToPoint, type Place } from './geo';

/** What is loaded; the countries in the order of the index. */
export interface Site {
  countries: Country[];
  airports: Airport[];
  defaults: Defaults;
}

/** What the user has changed for one device, in km; 0 is off (ZONE-50, ZONE-51). */
export interface Limits {
  border?: number;
  /** By country and level. */
  levels?: Partial<Record<string, Partial<Record<string, number>>>>;
}

export interface LimitSetting {
  country: string;
  /** Null is the border limit. */
  level: string | null;
  km: number;
  default: number;
  max: number;
  advisedAgainst: boolean;
}

export interface KnownRegion {
  name: string;
  country: string;
  /** A level, or `country` or `always`, which no level is called (CTRY-11). */
  level: string;
  title: Text | string;
}

/** Why a place carries a region (ZONE-33). */
export type Why =
  | { kind: 'always' | 'inside' }
  /** `near`: neighbour; `point`: distance to its point; `closest`: the closest one. */
  | { kind: 'near' | 'point' | 'closest'; km: number };

export interface Region extends KnownRegion {
  /** The region it hangs under; null is the top. */
  under: string | null;
  why: Why;
  /** What has ground; null for the country and `always` regions. */
  zone: Zone | Airport | null;
}

export interface Location {
  country: Country;
  home: Zone;
}

/** In km. */
const MILLIMETRE = 1e-6;

interface Found {
  zone: Zone | Airport;
  why: Why;
}

/** On the globe, once (ZONE-01): a map that goes round it gives other numbers. */
function isCoordinate({ lat, lon }: { lat: unknown; lon: unknown }): boolean {
  const isWithin = (value: unknown, most: number): boolean =>
    typeof value === 'number' && Math.abs(value) <= most;
  return isWithin(lat, 90) && isWithin(lon, 180);
}

/** The countries to load before a place is worked out (ZONE-65). */
export function toLoad(place: Place, index: IndexEntry[], limits: Limits = {}): IndexEntry[] {
  return index.filter(
    ({ box, reach }) => kmToBox(place, box) <= Math.max(reach, limits.border ?? 0),
  );
}

/** Null where the place is refused (ZONE-05). */
export function locate(place: Place, { countries, defaults }: Site): Location | null {
  if (!isCoordinate(place)) return null;
  for (const country of countries) {
    const home = placeAreas(country).find(({ area }) => area && holds(area, place));
    if (home) return { country, home };
  }
  for (const country of countries) {
    const home = holds(country.territory, place) && nearestArea(place, country)?.zone;
    if (home) return { country, home };
  }
  let nearest: (Location & { km: number }) | null = null;
  for (const country of countries) {
    const found = nearestArea(
      place,
      country,
      kmOf(country.file.place.gapKm, country.file, defaults),
    );
    if (found && isNearer(found.km, nearest?.km)) {
      nearest = { country, home: found.zone, km: found.km };
    }
  }
  return nearest && { country: nearest.country, home: nearest.home };
}

/**
 * As a tree is read: each straight after the one it hangs under, with how deep it is (UI-44). Of
 * those under one, the order stays.
 */
export function asTree(regions: Region[]): { region: Region; depth: number }[] {
  const names = new Set(regions.map(({ name }) => name));
  const below = (under: string | null, depth: number): { region: Region; depth: number }[] =>
    regions
      .filter(
        (region) =>
          (region.under !== null && names.has(region.under) ? region.under : null) === under,
      )
      .flatMap((region) => [{ region, depth }, ...below(region.name, depth + 1)]);
  return below(null, 0);
}

/** Null where the place is refused (ZONE-05). */
export function regionsAt(place: Place, site: Site, limits: Limits = {}): Region[] | null {
  const location = locate(place, site);
  if (!location) return null;
  const regions = new Map<string, Region>();
  for (const region of [
    ...ownRegions(place, location, site, limits),
    ...countriesAcross(place, location.country, site, limits).flatMap((across) =>
      regionsAcross(place, across.country, across.km, site, limits),
    ),
  ]) {
    if (!regions.has(region.name)) regions.set(region.name, region);
  }
  for (const region of regions.values()) {
    if (region.under !== null && !regions.has(region.under)) region.under = null;
  }
  return [...regions.values()];
}

/** The limits the user can change at a place (ZONE-50 to ZONE-52). */
export function limitSettings(place: Place, site: Site, limits: Limits = {}): LimitSetting[] {
  const location = locate(place, site);
  if (!location) return [];
  const { defaults } = site;
  const setting = (
    country: Country,
    level: Level | null,
    byDefault: number,
    changed: number | undefined,
  ): LimitSetting => {
    const km = changed ?? byDefault;
    return {
      country: country.file.id,
      level: level?.id ?? null,
      km,
      default: byDefault,
      max: level?.limitMax ?? defaults.adjust.maxKm,
      advisedAgainst: km > byDefault * defaults.adjust.warnAbove,
    };
  };
  const ofLevel = (country: Country, level: Level): LimitSetting[] => {
    const rule = level.join?.find(hasLimit);
    if (!level.limit || !rule) return [];
    const changed = limits.levels?.[country.file.id]?.[level.id];
    return [setting(country, level, kmOf(rule.km, country.file, defaults), changed)];
  };
  const { country } = location;
  const border = kmOf(country.file.abroad.km, country.file, defaults);
  return [
    ...country.file.levels.flatMap((level) => ofLevel(country, level)),
    ...(border > 0 ? [setting(country, null, border, limits.border)] : []),
    ...countriesAcross(place, country, site, limits).flatMap((across) =>
      levelsAcross(across.country).flatMap((level) => ofLevel(across.country, level)),
    ),
  ];
}

/** Limits that the place does not have, or out of range, wherever they come from (ZONE-51). */
export function wrongLimits(place: Place, site: Site, limits: unknown): string[] {
  if (typeof limits !== 'object' || limits === null) return ['limits'];
  const { border, levels = {} } = limits as { border?: unknown; levels?: unknown };
  // Which countries are in reach depends on it.
  const settings = limitSettings(place, site, typeof border === 'number' ? { border } : {});
  const isRight = (country: string | null, level: string | null, km: unknown): boolean =>
    settings.some(
      (setting) =>
        setting.level === level &&
        (country === null || setting.country === country) &&
        typeof km === 'number' &&
        km >= 0 &&
        km <= setting.max,
    );
  const entriesOf = (value: unknown): [string, unknown][] | null =>
    typeof value === 'object' && value !== null ? Object.entries(value) : null;
  const byCountry = entriesOf(levels);
  const wrong = byCountry?.flatMap(([country, byLevel]) => {
    const entries = entriesOf(byLevel);
    if (!entries) return [country];
    return entries
      .filter(([level, km]) => !isRight(country, level, km))
      .map(([level]) => `${country}.${level}`);
  });
  return [
    ...(border === undefined || isRight(null, null, border) ? [] : ['border']),
    ...(wrong ?? ['levels']),
  ];
}

/** Every region name that is given anywhere, also by retired airports (ZONE-62, ZONE-75). */
export function knownRegions(site: Site): Map<string, KnownRegion> {
  const known = new Map<string, KnownRegion>();
  for (const [region] of everyRegion(site))
    if (!known.has(region.name)) known.set(region.name, region);
  return known;
}

/** Those of these names that the site gives, with their ground, to be drawn (MAP-37). */
export function regionsNamed(names: ReadonlySet<string>, site: Site): Region[] {
  const found = new Map<string, Region>();
  for (const [region, zone] of everyRegion(site)) {
    if (names.has(region.name) && !found.has(region.name)) {
      found.set(region.name, { ...region, under: null, why: { kind: 'inside' }, zone });
    }
  }
  return [...found.values()];
}

function* everyRegion({
  countries,
  airports,
}: Site): Generator<[KnownRegion, Zone | Airport | null]> {
  for (const { file, zones } of countries) {
    yield [{ name: file.tag, country: file.id, level: 'country', title: file.names }, null];
    for (const { region, name } of file.always) {
      yield [{ name: region, country: file.id, level: 'always', title: name }, null];
    }
    for (const level of file.levels) {
      const list = takesAirports(level) ? airports : (zones.get(level.id) ?? []);
      for (const zone of list) {
        const name = regionName(level, zone.code);
        if (name !== null)
          yield [{ name, country: file.id, level: level.id, title: zone.name }, zone];
      }
    }
  }
}

/** By more than a millimetre, as less may be rounding (ZONE-08). */
export function isNearer(km: number, than = Infinity): boolean {
  return km < than - MILLIMETRE;
}

/** To put in order: as far where they differ by rounding alone. */
function inMm(km: number): number {
  return Math.round(km / MILLIMETRE);
}

function placeAreas({ file, zones }: Country): Zone[] {
  return zones.get(file.place.level) ?? [];
}

function nearestArea(
  place: Place,
  country: Country,
  limit = Infinity,
): { zone: Zone; km: number } | null {
  let nearest: { zone: Zone; km: number } | null = null;
  for (const zone of placeAreas(country)) {
    if (!zone.area) continue;
    const km = kmToArea(place, zone.area, nearest?.km ?? limit);
    if (isNearer(km, nearest?.km)) nearest = { zone, km };
  }
  return nearest;
}

function ownRegions(
  place: Place,
  { country, home }: Location,
  { airports, defaults }: Site,
  limits: Limits,
): Region[] {
  const { file } = country;
  const inside = zonesAround(place, country, home);
  const always = file.always.map(({ region, parent, name }): Region => ({
    name: region,
    country: file.id,
    level: 'always',
    title: name,
    under: parent ?? null,
    why: { kind: 'always' },
    zone: null,
  }));
  const ofLevel = (level: Level): Found[] => {
    const zones = country.zones.get(level.id) ?? [];
    const found = (level.join ?? []).flatMap((rule): Found[] => {
      const limit = hasLimit(rule) ? limitOf(level, rule, country, defaults, limits) : 0;
      switch (rule.rule) {
        case 'inside':
          return zones.filter((zone) => inside.has(zone)).map((zone) => insideOf(zone));
        case 'near':
          return within(limit, zones, (zone) => kmToZone(place, zone, limit), 'near');
        case 'radius':
          return within(limit, zones, (zone) => kmToOwnPoint(place, zone), 'point');
        case 'beside':
          return within(limit, zones, (zone) => kmBeside(zone, rule.of, inside), 'near');
        case 'nearest':
          return closest(place, rule.of ? airports.filter(({ retired }) => !retired) : zones);
      }
    });
    return inOrder(place, zones, found);
  };
  return [
    ...always,
    countryRegion(country, { kind: 'inside' }),
    ...zoneRegions(country, file.levels, ofLevel),
  ];
}

/** The areas around a place, and their groups (ZONE-12, ZONE-20). */
function zonesAround(place: Place, { file, zones }: Country, home: Zone): Set<Zone> {
  const overlapping = file.levels
    .filter(({ overlaps }) => overlaps)
    .flatMap(({ id }) => zones.get(id) ?? [])
    .filter(({ area }) => area && holds(area, place));
  return new Set([home, ...overlapping].flatMap((zone) => [zone, ...zone.groups]));
}

function insideOf(zone: Zone): Found {
  return { zone, why: { kind: 'inside' } };
}

function within(
  limit: number,
  zones: Zone[],
  distance: (zone: Zone) => number,
  kind: 'near' | 'point',
): Found[] {
  if (limit <= 0) return [];
  return zones.flatMap((zone) => {
    const km = distance(zone);
    return km <= limit ? [{ zone, why: { kind, km } }] : [];
  });
}

function closest(place: Place, candidates: (Zone | Airport)[]): Found[] {
  let nearest: { zone: Zone | Airport; km: number } | null = null;
  for (const zone of candidates) {
    const km = kmToOwnPoint(place, zone);
    if (isNearer(km, nearest?.km)) nearest = { zone, km };
  }
  return nearest ? [{ zone: nearest.zone, why: { kind: 'closest', km: nearest.km } }] : [];
}

function kmToOwnPoint(place: Place, { point }: Zone | Airport): number {
  return point ? kmToPoint(place, point) : Infinity;
}

/** Infinity if it is further than `limit`. */
export function kmToZone(place: Place, zone: Zone, limit: number): number {
  let nearest = Infinity;
  for (const part of zone.ground) {
    const toArea = part.area ? kmToArea(place, part.area, Math.min(limit, nearest)) : Infinity;
    nearest = Math.min(nearest, toArea, kmToOwnPoint(place, part));
  }
  return nearest;
}

/** From the border of an area of the level that the place is in, to that of a member. */
function kmBeside(zone: Zone, level: string, inside: Set<Zone>): number {
  const members = [...zone.members].filter((member) => member.level === level);
  const areas = [...inside].filter((area) => area.level === level);
  return Math.min(
    ...areas.flatMap((area) =>
      members.map((member) => (member === area ? 0 : (area.beside.get(member) ?? Infinity))),
    ),
  );
}

/** Each zone once, with its plainest reason, in the order of ZONE-27. */
function inOrder(place: Place, zones: Zone[], found: Found[]): Found[] {
  const best = new Map<Zone | Airport, Found>();
  for (const item of found) {
    const before = best.get(item.zone);
    if (!before || kmOfWhy(item.why) < kmOfWhy(before.why)) best.set(item.zone, item);
  }
  const rank = ({ zone, why }: Found): number => {
    if (why.kind !== 'inside') return kmOfWhy(why);
    return zone.point ? kmToOwnPoint(place, zone) : -1;
  };
  const ranked = [
    ...zones.flatMap((zone) => best.get(zone) ?? []),
    ...[...best.values()].filter(({ zone }) => !('level' in zone)),
  ];
  return ranked.sort((a, b) => inMm(rank(a)) - inMm(rank(b)));
}

function kmOfWhy(why: Why): number {
  return 'km' in why ? why.km : -1;
}

function countryRegion({ file }: Country, why: Why): Region {
  return {
    name: file.tag,
    country: file.id,
    level: 'country',
    title: file.names,
    under: file.parent ?? null,
    why,
    zone: null,
  };
}

/** The regions of the levels, each under what it hangs under (ZONE-29). */
function zoneRegions(
  { file }: Country,
  levels: Level[],
  ofLevel: (level: Level) => Found[],
): Region[] {
  const names = new Map<Zone | Airport, string>();
  const regions: Region[] = [];
  for (const level of levels) {
    for (const { zone, why } of ofLevel(level)) {
      const name = regionName(level, zone.code);
      if (name === null) continue;
      names.set(zone, name);
      const groups = 'groups' in zone ? [...zone.groups] : [];
      const parent = groups.find((group) => group.level === level.parent && names.has(group));
      regions.push({
        name,
        country: file.id,
        level: level.id,
        title: zone.name,
        under: (parent && names.get(parent)) ?? file.tag,
        why,
        zone,
      });
    }
  }
  return regions;
}

/** The other countries within the border limit, the nearest first (ZONE-40 to ZONE-43). */
function countriesAcross(
  place: Place,
  own: Country,
  { countries, defaults }: Site,
  limits: Limits,
): { country: Country; km: number }[] {
  if (kmOf(own.file.abroad.km, own.file, defaults) === 0) return [];
  return countries
    .flatMap((country) => {
      const limit = borderLimit(country, defaults, limits);
      if (country === own || limit <= 0) return [];
      const nearest = nearestArea(place, country, limit);
      return nearest ? [{ country, km: nearest.km }] : [];
    })
    .sort((a, b) => inMm(a.km) - inMm(b.km));
}

function regionsAcross(
  place: Place,
  country: Country,
  km: number,
  { defaults }: Site,
  limits: Limits,
): Region[] {
  const border = borderLimit(country, defaults, limits);
  const ofLevel = (level: Level): Found[] => {
    const near = level.join?.filter(hasLimit).find(({ rule }) => rule === 'near');
    const limit = near ? Math.min(border, limitOf(level, near, country, defaults, limits)) : border;
    const zones = country.zones.get(level.id) ?? [];
    const found = within(limit, zones, (zone) => kmToZone(place, zone, limit), 'near');
    return found.sort((a, b) => inMm(kmOfWhy(a.why)) - inMm(kmOfWhy(b.why)));
  };
  return [
    countryRegion(country, { kind: 'near', km }),
    ...zoneRegions(country, levelsAcross(country), ofLevel),
  ];
}

function levelsAcross({ file }: Country): Level[] {
  return file.levels.filter(({ id }) => file.abroad.levels.includes(id));
}

function borderLimit({ file }: Country, defaults: Defaults, limits: Limits): number {
  return limits.border ?? kmOf(file.abroad.km, file, defaults);
}

export function limitOf(
  level: Level,
  rule: LimitRule,
  { file }: Country,
  defaults: Defaults,
  limits: Limits,
): number {
  const changed = level.limit && limits.levels?.[file.id]?.[level.id];
  return changed ?? kmOf(rule.km, file, defaults);
}

function hasLimit(rule: Rule): rule is LimitRule {
  return 'km' in rule;
}

function takesAirports(level: Level): boolean {
  return level.join?.some((rule) => rule.rule === 'nearest' && rule.of === 'airports') ?? false;
}

/** The level a row says after its name, but not where the name already has it, as `Bergen Airport, Flesland` has airport (UI-44). */
export function levelShown(name: string, level: string): string {
  return level === '' || name.toLowerCase().includes(level.toLowerCase()) ? '' : level;
}
