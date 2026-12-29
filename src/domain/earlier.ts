// Links of the earlier site (chapter 05, "Earlier links"): fields joined by `~`, each a one-character
// key and its value, made into a link of ours that means what it meant, as near as chapter 04 can.
import type { Place } from './geo';
import { isNamePart, PLAIN, type Link, type LinkTask, type Refusal } from './link';
import { isCustomName } from './plan';
import { limitSettings, locate, type Limits, type Site } from './regions';
import { hasControl, isValid, type Changed, type Settings } from './settings';

/** What is dropped and named (LINK-33). */
export type Dropped =
  | 'password'
  | 'ownerInfo'
  | 'postcode'
  | 'companionPlace'
  | 'firmware'
  | 'timing'
  | 'step'
  | 'wholeMunicipality'
  | 'repeaterSettings'
  | 'channelRegions'
  | 'limits'
  | 'defaultRegion';

/** What the page says of a converted link besides (LINK-32, `N`). */
export type Note = 'position' | 'defaultRegion' | 'nameMayDiffer';

export interface Earlier {
  task: LinkTask;
  /** Null only for a task alone (LINK-36). */
  at: Place | null;
  name: string | null;
  changed: Changed;
  /** `d`: the country, the level of that number, or none; null where it was left out (LINK-32). */
  defaultRegion: 'country' | 'none' | number | null;
  /** By the level's earlier number, and whether the link gave it (LINK-33). */
  limits: { number: number; km: number; isGiven: boolean }[];
  border: number;
  isBorderGiven: boolean;
  regions: string[];
  channelRegions: boolean;
  dropped: Dropped[];
  notes: Note[];
}

const SECRETS: Partial<Record<string, Dropped>> = { g: 'password', a: 'password', o: 'ownerInfo' };
const ONE_DIGIT: Partial<Record<string, Dropped>> = {
  f: 'firmware',
  p: 'timing',
  z: 'step',
  '6': 'wholeMunicipality',
};
const REPEATER_KEYS = new Set('nNchldLuUPXGmtDMBAFR');
/** The limits by the earlier number of their level, and what each is left out. */
const LIMITS: Partial<Record<string, number>> = { '1': 50, '2': 25, '3': 0, '4': 25, '7': 2 };

const fieldsOf = (text: string): string[] => text.split('~').filter((field) => field !== '');

const isPreview = (text: string): boolean => text.startsWith('at=') || text.includes('&at=');

/** Without passwords and owner info, before anything else, and what went (LINK-30). */
export function withoutSecrets(text: string): { text: string; dropped: Dropped[] } {
  // A preview's link has other keys, and is refused as one (chapter 05, "Earlier links").
  if (isPreview(text)) return { text, dropped: [] };
  const fields = text.split('~');
  const kept = fields.filter((field) => !SECRETS[field.slice(0, 1)]);
  const dropped = fields.flatMap((field) => SECRETS[field.slice(0, 1)] ?? []);
  return { text: kept.join('~'), dropped: [...new Set(dropped)] };
}

/** Whether a link is the earlier site's: what does not begin with `link=`. */
export const isEarlier = (text: string): boolean => !text.startsWith('link=');

/**
 * Read and checked, every field, or refused whole (LINK-31). A preview's link is refused as one.
 * The limits and default region are given levels by `fromEarlier`, once the country is loaded.
 */
export function readEarlier(
  text: string,
): { kind: 'earlier'; earlier: Earlier } | { kind: 'preview' } | Refusal {
  const wrong = (key: string | null): Refusal => ({ kind: 'wrong', key });
  if (isPreview(text)) return { kind: 'preview' };
  const { text: kept, dropped } = withoutSecrets(text);
  const values = new Map<string, string>();
  for (const field of fieldsOf(kept)) {
    const key = field.slice(0, 1);
    const value = decode(field.slice(1));
    if (values.has(key)) return wrong(key);
    if (value === null || hasControl(value)) return wrong(key);
    values.set(key, value);
  }

  const version = values.get('V') ?? '1';
  if (version !== '1') {
    return /^\d+$/.test(version) && Number(version) > 1 ? { kind: 'newer' } : wrong('V');
  }
  const taskOf = { '0': 'repeater', '1': 'companion', '2': 'update' } as const;
  const v = values.get('v') ?? '0';
  if (!(v in taskOf)) return wrong('v');
  const task = taskOf[v as keyof typeof taskOf];
  const others = [...values.keys()].filter((key) => key !== 'V' && key !== 'v');

  const earlier: Earlier = {
    task,
    at: null,
    name: null,
    changed: {},
    defaultRegion: null,
    limits: [],
    border: 0,
    isBorderGiven: false,
    regions: [],
    channelRegions: true,
    dropped,
    notes: [],
  };
  // A task alone, as recommended now; any other without a place is refused (LINK-36).
  if (others.length === 0) return values.has('v') ? { kind: 'earlier', earlier } : wrong(null);
  if (task === 'update') return wrong('v');
  const at = values.get('@') ?? values.get('$');
  if (at === undefined) return wrong(null);

  for (const [key, value] of values) {
    if (key === 'V' || key === 'v') continue;
    const isTheirs = task === 'companion' ? REPEATER_KEYS.has(key) : key === 's';
    const result = take(earlier, key, value, values);
    if (!result) return wrong(KNOWN.has(key) ? key : null);
    if (isTheirs)
      earlier.dropped.push(task === 'companion' ? 'repeaterSettings' : 'channelRegions');
  }
  if (task === 'repeater') withDefaults(earlier, values);
  earlier.limits = Object.entries(LIMITS).map(([key, byDefault = 0]) => {
    const given = values.get(key);
    return { number: Number(key), km: Number(given ?? byDefault), isGiven: given !== undefined };
  });
  earlier.border = Number(values.get('5') ?? 0);
  earlier.isBorderGiven = values.has('5');
  earlier.dropped = [...new Set(earlier.dropped)];
  return { kind: 'earlier', earlier };
}

/** Every key of an earlier link, to name one that fails. */
const KNOWN = new Set('@$VvnNchldLuUPXGmtDMBAF123457sRfpz6');

/** `+` is a space, and the rest percent-encoded (LINK-34); text that cannot be decoded fails. */
function decode(raw: string): string | null {
  try {
    return decodeURIComponent(raw.replaceAll('+', ' '));
  } catch {
    return null;
  }
}

/** Eight base64url digits: latitude − 57 and longitude − 3, each 24 bits in 1/100,000 degree. */
function placeOf(digits: string): Place | null {
  if (!/^[A-Za-z0-9_-]{8}$/.test(digits)) return null;
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const number = (four: string): number => {
    const n = Array.from(four, (digit) => ALPHABET.indexOf(digit)).reduce(
      (sum, d) => sum * 64 + d,
      0,
    );
    return n >= 0x800000 ? n - 0x1000000 : n;
  };
  const degrees = (four: string, from: number): number =>
    Math.round((from + number(four) / 1e5) * 1e5) / 1e5;
  const place = { lat: degrees(digits.slice(0, 4), 57), lon: degrees(digits.slice(4), 3) };
  return Math.abs(place.lat) <= 90 && Math.abs(place.lon) <= 180 ? place : null;
}

const pick =
  <T>(...options: T[]) =>
  (value: string): T | undefined =>
    /^\d$/.test(value) ? options[Number(value)] : undefined;

/** The settings of single digits, by key. */
const CHOICES: Partial<Record<string, [keyof Changed, (value: string) => unknown]>> = {
  c: ['codingRate', pick(5, 6, 7, 8)],
  h: ['pathHashMode', pick(0, 1, 2)],
  l: ['loopDetect', pick('minimal', 'moderate', 'strict')],
  L: ['sharePosition', pick('no', 'pin', 'gps', 'no')],
  u: ['unscoped', pick('pass', 'limit', 'drop')],
  P: ['powerSaving', pick('on', 'off')],
  X: ['femRxGain', pick('on', 'off')],
};
/** The settings of numbers, by key. */
const NUMBERS: Partial<Record<string, keyof Settings>> = {
  U: 'unscopedHops',
  G: 'agcResetInterval',
  t: 'txPower',
  D: 'dutyCycle',
  M: 'floodMax',
  B: 'floodMaxAdvert',
  A: 'advertInterval',
};

/** One field checked and put; false if it fails (LINK-31). */
function take(earlier: Earlier, key: string, value: string, values: Map<string, string>): boolean {
  const choice = CHOICES[key];
  const setting = NUMBERS[key];
  const digit = ONE_DIGIT[key];
  if (choice) {
    const [name, read] = choice;
    const typed = read(value);
    if (typed === undefined) return false;
    earlier.changed = { ...earlier.changed, [name]: typed };
    return true;
  }
  if (setting) {
    const typed = /^\d+$/.test(value) ? Number(value) : null;
    if (typed === null || !isValid(setting, typed)) return false;
    earlier.changed = { ...earlier.changed, [setting]: typed };
    return true;
  }
  if (digit) {
    earlier.dropped.push(digit);
    return /^\d$/.test(value);
  }
  if (key in LIMITS || key === '5') return PLAIN.test(value);
  switch (key) {
    case '@':
    case '$': {
      if (key === '$' && values.has('@')) {
        earlier.dropped.push('companionPlace');
        return placeOf(value.slice(0, 8)) !== null && (value.length === 8 || value.length === 12);
      }
      if (value.length === 12) earlier.dropped.push('postcode');
      earlier.at = placeOf(value.slice(0, 8));
      return earlier.at !== null && (value.length === 8 || value.length === 12);
    }
    case 'n':
    case 'N':
      if (key === 'N' && values.has('n')) return false;
      if (key === 'N') earlier.notes.push('nameMayDiffer');
      earlier.name = value;
      return isNamePart(value);
    case 'd': {
      const region = pick<Earlier['defaultRegion']>('country', 1, 2, 3, 4, 'none')(value);
      if (region === undefined) return false;
      earlier.defaultRegion = region;
      return true;
    }
    case 'm':
      earlier.changed = { ...earlier.changed, multiAcks: 1 };
      return value === '' || value === '1';
    case 'F': {
      const hours = value === 'auto' ? 'key' : /^\d+$/.test(value) ? Number(value) : null;
      earlier.changed = { ...earlier.changed, floodAdvertHours: hours ?? 0 };
      return hours === 'key' || (hours !== null && isValid('floodAdvertHours', hours));
    }
    case 's':
      earlier.channelRegions = false;
      return value === '';
    case 'R': {
      const names = value.split(',');
      earlier.regions = names;
      return names.every(isCustomName) && new Set(names).size === names.length;
    }
    default:
      return false;
  }
}

/** What a repeater's key left out has, whatever is recommended now (LINK-32). */
const LEFT_OUT: Changed = {
  codingRate: 5,
  loopDetect: 'minimal',
  sharePosition: 'no',
  unscoped: 'limit',
  unscopedHops: 4,
  powerSaving: 'on',
  femRxGain: null,
  agcResetInterval: null,
  multiAcks: 0,
  txPower: 22,
  dutyCycle: 10,
  floodMax: 64,
  floodMaxAdvert: 8,
  advertInterval: 240,
  floodAdvertHours: 72,
};

function withDefaults(earlier: Earlier, values: Map<string, string>): void {
  earlier.changed = { ...LEFT_OUT, ...earlier.changed };
  // The earlier site left these as they were; now they are none and 0, 0 (LINK-32).
  if (!values.has('L')) earlier.notes.push('position');
  if (!values.has('d')) earlier.notes.push('defaultRegion');
}

/**
 * The link it becomes at its place, with what was dropped (LINK-33, LINK-35, LINK-37): a limit
 * goes to the level marked with its number, in the place's country and in each it carries across
 * the border; a default region to that of the place's country. Null outside every country (ZONE-05).
 */
export function fromEarlier(
  earlier: Earlier,
  site: Site,
): { link: Link; dropped: Dropped[]; notes: Note[] } | null {
  const { at } = earlier;
  const link: Link = {
    task: earlier.task,
    step: null,
    at,
    name: earlier.task === 'repeater' ? earlier.name : null,
    changed: earlier.task === 'repeater' ? earlier.changed : {},
    regions: earlier.task === 'repeater' ? earlier.regions : [],
    limits: {},
    channelRegions: earlier.task === 'companion' ? earlier.channelRegions : true,
  };
  const dropped = [...earlier.dropped];
  const notes = earlier.task === 'repeater' ? earlier.notes : [];
  if (!at) return { link, dropped, notes };
  const location = locate(at, site);
  if (!location) return null;

  const settings = limitSettings(at, site, { border: earlier.border });
  const countries = new Map(site.countries.map((country) => [country.file.id, country.file]));
  const levels: NonNullable<Limits['levels']> = {};
  for (const { number, km, isGiven } of earlier.limits) {
    const found = settings.filter(
      ({ country, level }) =>
        countries.get(country)?.levels.find(({ id }) => id === level)?.earlier === number,
    );
    for (const { country, level } of found) {
      if (level !== null) levels[country] = { ...levels[country], [level]: km };
    }
    if (found.length === 0 && isGiven) dropped.push('limits');
  }
  const hasBorder = settings.some(({ level }) => level === null);
  if (!hasBorder && earlier.isBorderGiven) dropped.push('limits');
  link.limits = {
    ...(Object.keys(levels).length > 0 && { levels }),
    ...(hasBorder && { border: earlier.border }),
  };

  if (earlier.task === 'repeater') {
    const region = earlier.defaultRegion ?? 'none';
    const level =
      typeof region === 'number'
        ? location.country.file.levels.find(({ earlier: n }) => n === region)
        : undefined;
    if (typeof region === 'number' && !level) dropped.push('defaultRegion');
    link.changed = {
      ...link.changed,
      defaultRegion: typeof region === 'number' ? (level?.id ?? 'none') : region,
    };
  }
  return { link, dropped: [...new Set(dropped)], notes };
}
