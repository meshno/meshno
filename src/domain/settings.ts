import type { CountryFile, Defaults, Text } from './country';

type OnOff = 'on' | 'off';

/** The hop limits offered for messages without a region (SET-25). */
export const UNSCOPED_HOPS = [1, 2, 3, 4, 5, 6, 8, 10, 16, 32];
/** The hop limits offered for all floods and for adverts, where 64 is no limit (SET-20, SET-21). */
export const HOPS = [...UNSCOPED_HOPS, 64];

/** A path is 64 bytes (MAX_PATH_SIZE); path hash mode n puts n + 1 bytes in each hop. */
const PATH_BYTES = 64;
/** The hop count is the low 6 bits of the path length (`Packet.h`, `getPathHashCount`). */
const MAX_HOPS = 63;
export const pathHashReach = (mode: number): { bytes: number; hops: number } => ({
  bytes: mode + 1,
  hops: Math.min(MAX_HOPS, Math.floor(PATH_BYTES / (mode + 1))),
});

/** From this many neighbours on: `txdelay`, `direct.txdelay` and `rxdelay`. */
export type DelayRow = [neighbours: number, tx: number, direct: number, rx: number];

/** Every setting of a repeater (chapter 04). Null is not sent. */
export interface Settings {
  frequency: number;
  bandwidth: number;
  spreadingFactor: number;
  codingRate: number;
  dutyCycle: number;
  txPower: number;
  agcResetInterval: number | null;
  femRxGain: OnOff | null;
  rxGain: OnOff | null;
  timing: DelayRow[];
  pathHashMode: number;
  loopDetect: 'minimal' | 'moderate' | 'strict';
  multiAcks: number;
  floodMax: number;
  floodMaxAdvert: number;
  advertInterval: number;
  /** The hours, or the lowest and highest of those found by key (SET-40). */
  floodAdvertHours: number | [low: number, high: number];
  unscoped: 'limit' | 'pass' | 'drop';
  unscopedHops: number;
  /** `none`, `country`, or a level. */
  defaultRegion: string;
  powerSaving: OnOff;
  sharePosition: 'pin' | 'gps' | 'no';
  guestPassword: string | null;
}

/** Only the country gives these, or the country and the default. */
const NOT_THE_USERS = ['frequency', 'bandwidth', 'spreadingFactor', 'timing'] as const;
type NotTheUsers = (typeof NOT_THE_USERS)[number] | 'floodAdvertHours';

/** What the user has changed. `key` is by key, between the hours of the country or default. */
export type Changed = Partial<Omit<Settings, NotTheUsers> & { floodAdvertHours: number | 'key' }>;

/** A value, and where it comes from (SET-06, CTRY-06). */
export interface Resolved<T> {
  value: T;
  from: 'user' | 'country' | 'default';
  source?: string;
  why?: Text;
}

export type ResolvedSettings = { [K in keyof Settings]: Resolved<Settings[K]> };

/** The user's, else the country's, else the default, each whole (SET-01). */
export function resolveSettings(
  { settings }: Pick<CountryFile, 'settings'>,
  defaults: Pick<Defaults, 'settings'>,
  changed: Changed = {},
): ResolvedSettings {
  const entries = Object.keys(defaults.settings).map((name) => {
    const given = settings[name];
    const byUser = changed[name as keyof Changed];
    const recommended = given
      ? {
          value: given.value,
          from: 'country',
          source: given.source,
          ...(given.why && { why: given.why }),
        }
      : { value: defaults.settings[name], from: 'default' };
    if (byUser === undefined) return [name, recommended];
    return [name, { value: byUser === 'key' ? recommended.value : byUser, from: 'user' }];
  });
  return Object.fromEntries(entries) as ResolvedSettings;
}

export const bytesOf = (text: string): number => new TextEncoder().encode(text).length;
/** Spaces alone: another white space is what it is, and is not dropped (SET-50, SET-55). */
export const trimSpaces = (text: string): string => text.replace(/^ +| +$/g, '');
export const hasControl = (text: string): boolean => /\p{Cc}/u.test(text);

const oneOf =
  (...values: unknown[]) =>
  (value: unknown): boolean =>
    values.includes(value);
const whole =
  (low: number, high: number, step = 1) =>
  (value: unknown): boolean =>
    Number.isInteger(value) && inRange(value, low, high) && Number(value) % step === 0;
/** That is written in plain decimal (SET-05). */
const number =
  (low: number, high: number) =>
  (value: unknown): boolean =>
    inRange(value, low, high) && /^\d+(\.\d+)?$/.test(String(value));
const inRange = (value: unknown, low: number, high: number): boolean =>
  typeof value === 'number' && value >= low && value <= high;
const orNull =
  (isValid: (value: unknown) => boolean) =>
  (value: unknown): boolean =>
    value === null || isValid(value);

const isHours = whole(3, 168);
const isRange = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every(whole(3, 96)) &&
  Number(value[0]) <= Number(value[1]);

/** Of a password, in bytes (SET-55). */
export const PASSWORD_BYTES = 15;

/** A password that has spaces at its ends is sent without them, so one of only spaces is none. */
export function isPassword(text: string): boolean {
  const sent = trimSpaces(text);
  return sent !== '' && bytesOf(sent) <= PASSWORD_BYTES && !hasControl(sent);
}

const isDelayRow = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length === 4 &&
  number(0, 20)(value[0]) &&
  number(0, 2)(value[1]) &&
  number(0, 2)(value[2]) &&
  number(0, 20)(value[3]);

/** What SET-03 accepts of each setting. */
const VALID: { [K in keyof Settings]: (value: unknown) => boolean } = {
  frequency: number(150, 2500),
  bandwidth: number(7.8, 500),
  spreadingFactor: whole(5, 12),
  codingRate: whole(5, 8),
  dutyCycle: whole(1, 100),
  txPower: whole(1, 22),
  agcResetInterval: orNull(whole(0, 1020, 4)),
  femRxGain: orNull(oneOf('on', 'off')),
  rxGain: orNull(oneOf('on', 'off')),
  timing: (value) => Array.isArray(value) && value.length > 0 && value.every(isDelayRow),
  pathHashMode: oneOf(0, 1, 2),
  loopDetect: oneOf('minimal', 'moderate', 'strict'),
  multiAcks: oneOf(0, 1),
  floodMax: whole(1, 64),
  floodMaxAdvert: whole(0, 64),
  advertInterval: (value) => value === 0 || whole(60, 240, 2)(value),
  floodAdvertHours: (value) => value === 0 || isHours(value) || isRange(value),
  unscoped: oneOf('limit', 'pass', 'drop'),
  unscopedHops: whole(1, 64),
  defaultRegion: (value) => typeof value === 'string' && value !== '' && !hasControl(value),
  powerSaving: oneOf('on', 'off'),
  sharePosition: oneOf('pin', 'gps', 'no'),
  guestPassword: orNull((value) => typeof value === 'string' && isPassword(value)),
};

/** Whether a value of any origin is one of the setting's (SET-03). */
export function isValid(name: keyof Settings, value: unknown): boolean {
  return VALID[name](value);
}

const isNotTheUsers = (name: string): boolean => NOT_THE_USERS.some((one) => one === name);

/** What is not valid of what the user has changed, wherever it comes from (SET-03). */
export function wrongChanges(changed: Record<string, unknown>): string[] {
  const isRight = ([name, value]: [string, unknown]): boolean => {
    if (!Object.hasOwn(VALID, name) || isNotTheUsers(name)) return false;
    if (name === 'floodAdvertHours' && !Array.isArray(value)) {
      return value === 'key' || isValid(name, value);
    }
    return name !== 'floodAdvertHours' && isValid(name as keyof Settings, value);
  };
  return Object.entries(changed)
    .filter((entry) => !isRight(entry))
    .map(([name]) => name);
}

/** The hours of flood adverts for a repeater's key (SET-40); 72 until it is known (SET-41). */
export function advertHours([low, high]: [number, number], publicKey: string | null): number {
  if (publicKey === null) return 72;
  let h = 0;
  for (const letter of publicKey.toUpperCase()) {
    h = (Math.imul(31, h) + letter.charCodeAt(0)) >>> 0;
  }
  return low + (h % (high - low + 1));
}

/** The delays for a number of neighbours (TIME-01); the first row where nothing is known (TIME-03). */
export function delaysFor(timing: DelayRow[], neighbours = 0): DelayRow {
  const row = timing.findLast(([from]) => from <= neighbours) ?? timing[0];
  if (!row) throw new Error('no delays');
  return row;
}
