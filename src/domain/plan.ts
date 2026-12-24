// What is sent to make a repeater's regions what they should be (chapter 04, "The plan").
import type { Site, Limits, KnownRegion, Region } from './regions';
import { bytesOf } from './settings';
import { NAME_BYTES, type Table, type TableRegion } from './table';

/** The regions a repeater holds. */
export const MOST_REGIONS = 32;
/** What fits in a line over USB (CMD-05). */
export const USB_BYTES = 158;

/** What the place and the user want. */
export interface Wish {
  /** The regions of the place, in order. */
  wanted: Pick<Region, 'name' | 'under'>[];
  /** Added by hand (REG-11). */
  custom: string[];
  /** Floods without a region pass, or are dropped. */
  allows: boolean;
  /** Null is none. Undefined leaves it as it is. */
  default: string | null | undefined;
}

/** A region that the repeater has and the place does not carry, offered for removal (REG-14). */
export interface Removable {
  region: KnownRegion;
  /** It would be wanted with wider limits (REG-19). */
  wider: boolean;
  ticked: boolean;
  /** It is the repeater's default, and the plan sets no other (REG-32). */
  isDefault: boolean;
}

export interface Plan {
  /** First `region allowf` or `region denyf` (REG-20). */
  before: string[];
  /** From REG-21 on, after the hop limit of SET-25. */
  after: string[];
}

export interface Line {
  /** How long a line can be, in bytes. */
  bytes: number;
  /** Whether the firmware has `region def` (REG-33). */
  hasDef: boolean;
}

/** The regions of the repeater that are ours and not wanted, and the others, which stay. */
export function sortRegions(
  table: Table,
  wish: Wish,
  known: Map<string, KnownRegion>,
  wider: ReadonlySet<string>,
): { removable: Removable[]; staying: string[] } {
  const kept = new Set([...wish.wanted.map(({ name }) => name), ...wish.custom]);
  const blocked = new Set(
    table.regions.filter(({ isValid }) => !isValid).flatMap(({ under }) => under ?? []),
  );
  const removable: Removable[] = [];
  const staying: string[] = [];
  for (const { name, isValid } of table.regions) {
    const region = known.get(name);
    if (!region || kept.has(name) || !isValid || blocked.has(name)) {
      if (!kept.has(name)) staying.push(name);
      continue;
    }
    const isWider = wider.has(name);
    const isDefault = isLockedDefault(name, table, wish);
    removable.push({ region, wider: isWider, ticked: !isWider && !isDefault, isDefault });
  }
  return { removable, staying };
}

/** As a default that is left would point at nothing (REG-32). */
const isLockedDefault = (name: string, table: Table, wish: Wish): boolean =>
  table.default === name && (wish.default === undefined || wish.default === name);

/** No regions to remove. */
export const NO_NAMES: ReadonlySet<string> = new Set();

/** The names ticked for removal at first (REG-14). */
export const tickedNames = (removable: Removable[]): ReadonlySet<string> =>
  new Set(removable.filter(({ ticked }) => ticked).map(({ region }) => region.name));

/** The lines, or the regions that would be too many (REG-18). Null is a repeater not read (CMD-04). */
export function planRegions(
  table: Table | null,
  wish: Wish,
  removed: ReadonlySet<string>,
  line: Line = { bytes: USB_BYTES, hasDef: true },
): Plan | { tooMany: string[] } {
  const now = table?.regions ?? [];
  const byName = new Map(now.map((region) => [region.name, region]));
  const wantedNames = new Set(wish.wanted.map(({ name }) => name));
  const gone = new Set(
    now
      .filter(({ name, isValid }) => isValid && removed.has(name) && !wantedNames.has(name))
      .filter(({ name }) => !wish.custom.includes(name))
      .filter(({ name }) => !now.some((other) => !other.isValid && other.under === name))
      .filter(({ name }) => !table || !isLockedDefault(name, table, wish))
      .map(({ name }) => name),
  );
  const missing = [...wantedNames, ...wish.custom].filter((name) => !byName.has(name));
  const staying = now.filter(({ name }) => !gone.has(name));
  const afterwards = [...new Set([...staying.map(({ name }) => name), ...missing])];
  if (afterwards.length > MOST_REGIONS) return { tooMany: afterwards };

  const add = [
    ...(wish.wanted.some(({ name }) => needsPut(byName.get(name), gone))
      ? addWanted(wish.wanted, byName, gone, line)
      : []),
    ...wish.custom.filter((name) => !byName.get(name)?.allows).map((name) => `region put ${name}`),
  ];
  const removesFirst = now.length + missing.length > MOST_REGIONS;
  const isAdded = ({ name, allows }: TableRegion): boolean =>
    !removesFirst && (wantedNames.has(name) || (wish.custom.includes(name) && !allows));
  const free = staying
    .filter(({ under }) => under !== null && gone.has(under))
    .filter((region) => !isAdded(region))
    .flatMap(({ name, allows }) => [
      `region put ${name}`,
      ...(allows || wantedNames.has(name) || wish.custom.includes(name)
        ? []
        : [`region denyf ${name}`]),
    ]);
  const remove = deepestFirst([...gone], byName).map((name) => `region remove ${name}`);
  const changes = removesFirst ? [...free, ...remove, ...add] : [...add, ...free, ...remove];
  if (wish.default !== undefined && (!table || table.default !== wish.default)) {
    changes.push(`region default ${wish.default ?? '<null>'}`);
  }
  const before =
    table?.allows === wish.allows ? [] : [`region ${wish.allows ? 'allowf' : 'denyf'} *`];
  return { before, after: before.length + changes.length > 0 ? [...changes, 'region save'] : [] };
}

/** Missing, denying floods, or directly under one to be removed (REG-21). */
const needsPut = (region: TableRegion | undefined, gone: ReadonlySet<string>): boolean =>
  !region?.allows || (region.under !== null && gone.has(region.under));

/** The whole wanted tree (REG-21); on 1.15 only what needs it, and what it hangs under (REG-33). */
function addWanted(
  wanted: Wish['wanted'],
  now: Map<string, TableRegion>,
  gone: ReadonlySet<string>,
  { bytes, hasDef }: Line,
): string[] {
  if (hasDef) return defLines(wanted, bytes);
  const under = new Map(wanted.map((region) => [region.name, region.under]));
  const put = new Set<string>();
  for (const { name } of wanted) {
    if (!needsPut(now.get(name), gone)) continue;
    put.add(name);
    for (let above = under.get(name); above; above = under.get(above)) {
      if (now.get(above)?.under !== under.get(above)) put.add(above);
    }
  }
  return wanted
    .filter(({ name }) => put.has(name))
    .map(({ name, under: parent }) => `region put ${name}${parent === null ? '' : ` ${parent}`}`);
}

/** `region def`, over as many lines as it takes (REG-30, REG-31). */
export function defLines(wanted: Wish['wanted'], bytes: number): string[] {
  const START = 'region def';
  const lines: string[] = [];
  let line = START;
  let before: string | null = null;
  for (const { name, under } of wanted) {
    const jump = before !== null && under !== before ? `|${under ?? '*'}` : '';
    const longer = `${line}${jump} ${name}`;
    if (line === START || bytesOf(longer) <= bytes) {
      line = longer;
    } else {
      lines.push(line);
      const first = wanted[0]?.name ?? '';
      line = under === null ? `${START} ${name}` : `${START} ${first}|${under} ${name}`;
    }
    before = name;
  }
  return line === START ? lines : [...lines, line];
}

function deepestFirst(names: string[], now: Map<string, TableRegion>): string[] {
  const depth = (name: string): number => {
    const seen = new Set<string>();
    for (
      let at: string | null = name;
      at !== null && !seen.has(at);
      at = now.get(at)?.under ?? null
    )
      seen.add(at);
    return seen.size;
  };
  return [...names].sort((a, b) => depth(b) - depth(a));
}

/** Each limit 100 km, or its own highest if that is less (REG-19). */
export function widerLimits({ countries, defaults }: Site): Limits {
  const WIDE = 100;
  const { maxKm } = defaults.adjust;
  return {
    border: Math.min(WIDE, maxKm),
    levels: Object.fromEntries(
      countries.map(({ file }) => [
        file.id,
        Object.fromEntries(
          file.levels
            .filter(({ limit }) => limit)
            .map(({ id, limitMax = maxKm }) => [id, Math.min(WIDE, limitMax)]),
        ),
      ]),
    ),
  };
}

/** Of the regions at a place with the widest limits, the names, without the airport (REG-19). */
export function widerNames(regions: Region[]): Set<string> {
  return new Set(regions.filter(({ zone }) => !zone || 'level' in zone).map(({ name }) => name));
}

/** Why a name cannot be added by hand (REG-17). */
export type CustomProblem = 'form' | 'there' | 'ours';

export function isCustomName(name: string): boolean {
  return /^[\p{L}\p{N}_-]+$/u.test(name) && bytesOf(name) <= NAME_BYTES;
}

export function customProblem(
  name: string,
  has: string[],
  known: ReadonlyMap<string, unknown>,
): CustomProblem | null {
  if (!isCustomName(name)) return 'form';
  if (known.has(name)) return 'ours';
  if (has.some((other) => other.toLowerCase() === name.toLowerCase())) return 'there';
  return null;
}

/** After `region save`: wanted regions not there allowing floods, and removed ones still there (REG-29). */
export function afterSave(
  table: Table,
  wanted: string[],
  removed: ReadonlySet<string>,
): { missing: string[]; left: string[] } {
  const allowing = new Set(table.regions.filter(({ allows }) => allows).map(({ name }) => name));
  return {
    missing: wanted.filter((name) => !allowing.has(name)),
    left: table.regions.map(({ name }) => name).filter((name) => removed.has(name)),
  };
}
