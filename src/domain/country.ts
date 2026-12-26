import { makeArea, type Area, type Box, type Polygons, type Position } from './geo';

/** In English at least (CTRY-02). */
export type Text = { en: string } & Partial<Record<string, string>>;

export type DistanceName = 'wide' | 'medium' | 'local' | 'city' | 'abroad' | 'gap' | 'beside';
export type Distance = number | DistanceName;

export type Rule =
  | { rule: 'inside' }
  | { rule: 'near' | 'radius'; km: Distance }
  | { rule: 'nearest'; of?: 'airports' }
  | { rule: 'beside'; of: string; km: Distance };

/** A rule with a limit the user may change. */
export type LimitRule = Extract<Rule, { km: Distance }>;

export interface Level {
  id: string;
  label: Text;
  about?: Text;
  /** With `{code}`; null gives no region. */
  tag: string | null;
  parent?: string;
  overlaps?: boolean;
  join?: Rule[];
  default?: true;
  limit?: Text;
  limitMax?: number;
  /** A place is named by one zone of the level (CTRY-42). */
  one?: { among?: string };
  /** The earlier site's number for the level, in its links (LINK-35). */
  earlier?: number;
}

/** Text to what it counts as (ZONE-82). */
export type Letters = Partial<Record<string, string>>;

/** Where a name is taken from (CTRY-53). */
export interface NamingSource {
  /** `places`, or a level. */
  from: string;
  km?: Distance;
  maxRank?: number;
  notNamed?: string;
  unlessSharedBy?: number;
}

/** A value, where it comes from, and why (CTRY-03). */
export interface Given {
  value: unknown;
  source: string;
  why?: Text;
}

/** A place of the names for search: name, rank, longitude, latitude, other names. */
export type ListedPlace = [string, number, number, number, ...string[]];

/** What a channel shows besides its name (CHAN-09). */
interface Shown {
  label?: string;
  note?: Text;
  /** Advice for visitors, where the region depends on the place. */
  roam?: Text;
}

/** One of the four kinds (CHAN-01 to CHAN-04). */
export type Channel =
  | ({ name: string; region: string | null } & Shown)
  | ({ name: string; firstOf: string[] } & Shown)
  | ({ name: string; yourOwn: string } & Shown)
  | { every: string; prefer?: true; note?: Text };

/** What the region code reads of a country file. */
export interface CountryFile {
  id: string;
  tag: string;
  parent?: string;
  always: { region: string; parent?: string; name: Text }[];
  names: Text;
  place: { level: string; gapKm: Distance; describe: string[]; show?: string[]; hint: Text };
  levels: Level[];
  abroad: { km: Distance; levels: string[]; limit?: Text };
  distances?: Partial<Record<DistanceName, { value: number; source: string; why?: Text }>>;
  settings: Partial<Record<string, Given>>;
  /** The first view (MAP-63). */
  map: { view: Box };
  /** What the settings are held to; null is not known (CTRY-05). */
  radio: {
    name: string;
    band: number[] | null;
    maxDutyCycle: number | null;
    maxErpDbm: number | null;
    source: string;
  };
  /** Where people talk; `chat` is offered when a run stops (USB-42). */
  community: { kind: string; label: Text; url: string; for?: Text }[];
  /** The summary, who agreed on it and when it was last reviewed (CTRY-08). */
  about: { summary: Text; convention: Text; reviewed: string; blockNote?: string };
  /** Each dataset, its licence and what that demands; `credit` is shown (CTRY-08). */
  sources: {
    what: Text;
    name: string;
    url: string;
    licence: string | null;
    licenceUrl?: string;
    demands?: Text;
    credit?: string;
  }[];
  examples: {
    place: string;
    coordinates: string;
    /** One more place whose name shows how repeaters are named (UI-94). */
    reach?: { place: string; coordinates: [number, number] };
    /** Where the demos of `Why regions` begin, and the regions there they send to, narrowest first (UI-90). */
    story?: {
      place: string;
      coordinates: [number, number];
      regions: string[];
      /** Far away, for a direct message. */
      friend: { place: string; coordinates: [number, number] };
    };
  };
  languages: string[];
  /** The levels that can be searched, and letters that count as others. */
  search: { levels: string[]; letters?: Letters };
  channels: Channel[];
  naming: {
    template: string;
    upperCase?: boolean;
    place: NamingSource[];
    heading: NamingSource[];
  };
}

export interface Defaults {
  /** What the countries together are called, and what their regions are drawn from. */
  area: { name: Text; levels: Text };
  settings: Record<string, unknown>;
  distances: Record<DistanceName, number>;
  search: { letters?: Letters };
  /** Letters a channel name spells otherwise (CHAN-30). */
  channels: { letters?: Letters };
  adjust: { maxKm: number; warnAbove: number };
}

/** A country's line in the index. */
export interface IndexEntry {
  id: string;
  names: Text;
  box: Box;
  /** The larger of its gap and its border limit, in km (ZONE-65). */
  reach: number;
  /** A country for tests, as LabLand: shown only with `?lab` (CTRY-32). */
  lab?: true;
}

export interface ZoneData {
  code: string;
  name: string;
  /** Other official names. */
  names?: string[];
  /** The official full name, where the name is short for it. */
  full?: string;
  area?: Polygons;
  point?: Position;
  /** Level to codes. */
  in?: Record<string, string[]>;
  /** Codes of other areas of the level to the km from border to border (CTRY-76). */
  beside?: Record<string, number>;
}

/** What is generated for a country. */
export interface CountryData {
  territory: Polygons;
  /** By level. */
  zones: Record<string, ZoneData[]>;
}

export interface Airport {
  code: string;
  name: string;
  point: Position;
  retired?: boolean;
}

export interface Zone {
  level: string;
  code: string;
  name: string;
  /** Other official names, and the full one. */
  names: string[];
  /** The official full name, where the name is short for it. */
  full: string | null;
  area: Area | null;
  point: Position | null;
  /** Every group of it, and every zone it is a group of. */
  groups: Set<Zone>;
  members: Set<Zone>;
  /** What a distance to it is measured to: itself and, if it has no area, what is in it. */
  ground: Set<Zone>;
  /** Other areas of its level, to the km from border to border. */
  beside: Map<Zone, number>;
}

export interface Country {
  file: CountryFile;
  territory: Area;
  zones: Map<string, Zone[]>;
}

/** A country from its files, which the build has checked. */
export function makeCountry(file: CountryFile, data: CountryData): Country {
  const byCode = new Map(
    file.levels.map(({ id }) => [
      id,
      new Map((data.zones[id] ?? []).map((zone) => [zone.code, makeZone(id, zone)])),
    ]),
  );
  const find = (level: string, code: string): Zone => {
    const zone = byCode.get(level)?.get(code);
    if (!zone) throw new Error(`${file.id}: no zone ${code} on ${level}`);
    return zone;
  };
  const direct = new Map<Zone, Zone[]>();
  for (const [level, list] of Object.entries(data.zones)) {
    for (const { code, in: groups = {}, beside = {} } of list) {
      const zone = find(level, code);
      direct.set(
        zone,
        Object.entries(groups).flatMap(([id, codes]) => codes.map((group) => find(id, group))),
      );
      for (const [other, km] of Object.entries(beside)) zone.beside.set(find(level, other), km);
    }
  }
  for (const zone of direct.keys()) {
    addGroups(zone, zone, direct);
    for (const group of zone.groups) group.members.add(zone);
  }
  const directly = new Map<Zone, Zone[]>();
  for (const [zone, groups] of direct) {
    for (const group of groups) directly.set(group, [...(directly.get(group) ?? []), zone]);
  }
  for (const zone of direct.keys()) addGround(zone, zone, directly);
  const zones = new Map([...byCode].map(([id, codes]) => [id, [...codes.values()]]));
  return { file, territory: makeArea(data.territory), zones };
}

function makeZone(level: string, { code, name, names = [], full, area, point }: ZoneData): Zone {
  return {
    level,
    code,
    name,
    names: full ? [...names, full] : names,
    full: full ?? null,
    area: area ? makeArea(area) : null,
    point: point ?? null,
    groups: new Set(),
    members: new Set(),
    ground: new Set(),
    beside: new Map(),
  };
}

function addGroups(zone: Zone, from: Zone, direct: Map<Zone, Zone[]>): void {
  for (const group of direct.get(from) ?? []) {
    if (zone.groups.has(group)) continue;
    zone.groups.add(group);
    addGroups(zone, group, direct);
  }
}

/** Not below an area: what is in that may reach past it, as a postcode does. */
function addGround(zone: Zone, from: Zone, directly: Map<Zone, Zone[]>): void {
  zone.ground.add(from);
  if (from.area) return;
  for (const member of directly.get(from) ?? []) addGround(zone, member, directly);
}

export function kmOf(distance: Distance, file: CountryFile, defaults: Defaults): number {
  if (typeof distance === 'number') return distance;
  return file.distances?.[distance]?.value ?? defaults.distances[distance];
}

/** Null where the level gives no region (ZONE-13). */
export function regionName(level: Level, code: string): string | null {
  return level.tag?.replaceAll('{code}', () => code) ?? null;
}
