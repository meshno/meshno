// The lines that set a new repeater up (chapter 04, "The block"). What is shown is what is sent.
import type { Place } from './geo';
import { repeaterName } from './names';
import { isCustomName, planRegions, USB_BYTES, type Line, type Wish } from './plan';
import {
  locate,
  regionsAt,
  wrongLimits,
  type Limits,
  type Location,
  type Region,
  type Site,
} from './regions';
import {
  advertHours,
  bytesOf,
  delaysFor,
  hasControl,
  isPassword,
  isValid,
  resolveSettings,
  trimSpaces,
  wrongChanges,
  type Changed,
  type ResolvedSettings,
  type Settings,
} from './settings';
import type { Table } from './table';

/** What the user has chosen for one device. */
export interface Choices {
  changed: Changed;
  limits: Limits;
  /** The place part of the name (CTRY-53, CTRY-54). */
  part: string;
  ownerInfo: string;
  adminPassword: string;
  custom: string[];
}

/** What is known of the repeater, where it has been read. */
export interface Known {
  table: Table | null;
  /** Regions to be removed, by the user's ticks. */
  removed: ReadonlySet<string>;
  /** The answer to `gps advert`; null where it was not answered. */
  gpsAdvert: string | null;
  /** It has `set advert.loc`, on boards without GPS too: MeshCore 1.19 or newer (SET-58). */
  hasAdvertLoc?: boolean;
  /** The power settled with the board read, or null (CMD-07). */
  power: number | null;
  publicKey: string | null;
  /** A running repeater, whose stored position stays where it shares none (MESH-87). */
  keepsPosition?: boolean;
}

/** A repeater that has not been read (CMD-04). */
export const NOT_READ: Known = {
  table: null,
  removed: new Set(),
  gpsAdvert: null,
  power: null,
  publicKey: null,
};

/** Why there is no block: settings by name, and these. */
export type Refusal =
  | 'place'
  | 'name'
  | 'ownerInfo'
  | 'adminPassword'
  | 'samePassword'
  | 'regions'
  | 'limits'
  | 'line'
  | keyof Settings;

const OWNER_BYTES = 119;

/** Too long, or with a character that cannot be seen (SET-54). */
export const isOwnerInfoWrong = (ownerInfo: string): boolean =>
  bytesOf(trimSpaces(ownerInfo)) > OWNER_BYTES || hasControl(ownerInfo);

/** The lines in the order of CMD-01, or why there are none. */
export function blockFor(
  place: Place,
  site: Site,
  choices: Choices,
  known: Known = NOT_READ,
): { lines: string[] } | { refused: Refusal[] } {
  const { lines, refused } = linesFor(place, site, choices, known);
  return refused.length > 0 ? { refused } : { lines };
}

/** Refusals that leave no line to be made. */
const ALONE: readonly Refusal[] = [
  'name',
  'ownerInfo',
  'adminPassword',
  'samePassword',
  'regions',
  'line',
];

/**
 * The lines in the order of CMD-01, with what is wrong. A wrong name, owner info, password or
 * regions leaves out their lines alone, as does a line too long for `transport` (MESH-98, CMD-05); any
 * other refusal leaves none.
 */
export function linesFor(
  place: Place,
  site: Site,
  choices: Choices,
  known: Known = NOT_READ,
  transport: Line = { bytes: USB_BYTES, hasDef: true },
): { lines: string[]; refused: Refusal[] } {
  const location = locate(place, site);
  const regions = regionsAt(place, site, choices.limits);
  if (!location || !regions) return { lines: [], refused: ['place'] };
  const settings = resolveSettings(location.country.file, site.defaults, choices.changed);
  const name = repeaterName(choices.part, place, location);
  const refused = [
    ...refusalsOf(place, site, settings, choices, regions, known.power),
    ...(name.problems.length > 0 ? (['name'] as const) : []),
    // The guest password of a running repeater is not touched (MESH-102).
    ...(!known.keepsPosition && isSamePassword(settings, choices)
      ? (['samePassword'] as const)
      : []),
  ];
  if (refused.some((refusal) => !ALONE.includes(refusal))) return { lines: [], refused };
  const plan = refused.includes('regions')
    ? null
    : planRegions(
        known.table,
        wishFor(settings, choices, regions, location),
        known.removed,
        transport,
      );
  if (plan && 'tooMany' in plan) refused.push('regions');
  const regionPlan = plan && !('tooMany' in plan) ? plan : { before: [], after: [] };
  const unless = (refusal: Refusal, lines: string[]): string[] =>
    refused.includes(refusal) ? [] : lines;
  const lines = [
    ...radioLines(settings, known),
    ...routingLines(settings, known),
    ...unless('name', [`set name ${name.name}`]),
    ...positionLines(settings.sharePosition.value, place, known),
    ...line('set guest.password', trimSpaces(settings.guestPassword.value ?? '')),
    ...unless('ownerInfo', line('set owner.info', trimSpaces(choices.ownerInfo))),
    ...unless(
      'adminPassword',
      unless('samePassword', line('password', trimSpaces(choices.adminPassword))),
    ),
    ...regionPlan.before,
    ...unscopedLine(settings),
    ...regionPlan.after,
    `powersaving ${settings.powerSaving.value}`,
    'reboot',
  ];
  const fits = (one: string): boolean => bytesOf(one) <= transport.bytes && !hasControl(one);
  if (!lines.every(fits)) refused.push('line');
  return { lines: lines.filter(fits), refused };
}

/** The lines that set a place's regions as recommended, for UI-90's lookup; null outside every country. */
export function regionLinesAt(place: Place, site: Site): string[] | null {
  const choices = {
    changed: {},
    limits: {},
    part: '',
    ownerInfo: '',
    adminPassword: '',
    custom: [],
  };
  const wish = wishOf(place, site, choices);
  const made = wish && planRegions(null, wish, new Set());
  return made && !('tooMany' in made) ? [...made.before, ...made.after] : null;
}

/** The regions the place and the user want (chapter 04, "The plan"), or null without a place. */
export function wishOf(place: Place, site: Site, choices: Choices): Wish | null {
  const location = locate(place, site);
  const regions = regionsAt(place, site, choices.limits);
  if (!location || !regions) return null;
  const settings = resolveSettings(location.country.file, site.defaults, choices.changed);
  return wishFor(settings, choices, regions, location);
}

function wishFor(
  settings: ResolvedSettings,
  { custom }: Choices,
  regions: Region[],
  location: Location,
): Wish {
  return {
    wanted: regions,
    custom,
    allows: settings.unscoped.value !== 'drop',
    default: defaultRegionOf(settings.defaultRegion.value, regions, location),
  };
}

/** What is wrong with what goes into a line, wherever it comes from (SET-03, SET-50 to SET-55). */
function refusalsOf(
  place: Place,
  site: Site,
  settings: ResolvedSettings,
  choices: Choices,
  regions: Region[],
  power: number | null,
): Refusal[] {
  const names = Object.keys(settings) as (keyof Settings)[];
  const isWrong = (name: keyof Settings): boolean =>
    !isValid(name, settings[name].value) || wrong.includes(name);
  const wrong = wrongChanges(choices.changed);
  const { ownerInfo, adminPassword, custom, limits } = choices;
  const wanted = regions.map(({ name }) => name);
  const isCustom =
    custom.every((name) => isCustomName(name) && !wanted.includes(name)) &&
    new Set(custom).size === custom.length;
  const refusals: [Refusal, boolean][] = [
    ['txPower', power !== null && !isValid('txPower', power)],
    ['limits', wrongLimits(place, site, limits).length > 0],
    ['ownerInfo', isOwnerInfoWrong(ownerInfo)],
    ['adminPassword', adminPassword !== '' && !isPassword(adminPassword)],
    // A space in a name would put it under what comes after.
    ['regions', !isCustom],
  ];
  return [...names.filter(isWrong), ...refusals.filter(([, is]) => is).map(([refusal]) => refusal)];
}

/** From 1.19 a repeater refuses it, and before, a guest would be an admin (SET-55). */
function isSamePassword({ guestPassword }: ResolvedSettings, { adminPassword }: Choices): boolean {
  const admin = trimSpaces(adminPassword);
  return admin !== '' && admin === trimSpaces(guestPassword.value ?? '');
}

/** SET-10 to SET-15, with SET-28. */
function radioLines(settings: ResolvedSettings, { power }: Known): string[] {
  const { frequency, bandwidth, spreadingFactor, codingRate } = settings;
  const [, tx, direct, rx] = delaysFor(settings.timing.value);
  const radio = [frequency, bandwidth, spreadingFactor, codingRate].map(({ value }) =>
    plain(value),
  );
  return [
    `set radio ${radio.join(',')}`,
    `set dutycycle ${plain(settings.dutyCycle.value)}`,
    ...(power === null ? [] : [`set tx ${plain(power)}`]),
    ...line('set agc.reset.interval', settings.agcResetInterval.value),
    ...line('set radio.fem.rxgain', settings.femRxGain.value),
    ...line('set radio.rxgain', settings.rxGain.value),
    `set txdelay ${tx.toFixed(1)}`,
    `set direct.txdelay ${direct.toFixed(1)}`,
    `set rxdelay ${plain(rx)}`,
  ];
}

/** SET-16 to SET-23. */
function routingLines(settings: ResolvedSettings, { publicKey }: Known): string[] {
  const hours = settings.floodAdvertHours.value;
  return [
    'set repeat on',
    `set path.hash.mode ${plain(settings.pathHashMode.value)}`,
    `set loop.detect ${settings.loopDetect.value}`,
    `set multi.acks ${plain(settings.multiAcks.value)}`,
    `set flood.max ${plain(settings.floodMax.value)}`,
    `set flood.max.advert ${plain(settings.floodMaxAdvert.value)}`,
    `set advert.interval ${plain(settings.advertInterval.value)}`,
    `set flood.advert.interval ${plain(typeof hours === 'number' ? hours : advertHours(hours, publicKey))}`,
  ];
}

/** SET-25: 64 is no limit. */
function unscopedLine({ unscoped, unscopedHops }: ResolvedSettings): string[] {
  if (unscoped.value === 'drop') return [];
  return [`set flood.max.unscoped ${plain(unscoped.value === 'pass' ? 64 : unscopedHops.value)}`];
}

/** SET-56 to SET-59. */
function positionLines(
  share: Settings['sharePosition'],
  { lat, lon }: Place,
  { gpsAdvert, hasAdvertLoc = false, keepsPosition = false }: Known,
): string[] {
  if (share === 'gps') return ['gps on', 'gps advert share'];
  // A running repeater that shares nothing keeps its stored position, not zeroed (MESH-87).
  if (keepsPosition && share === 'no') return [];
  const [north, east] = share === 'pin' ? [lat, lon] : [0, 0];
  // The stored position is shared, or none. Before 1.19 a board without GPS commands knows neither.
  const policy = share === 'pin' ? 'prefs' : 'none';
  const isSet =
    gpsAdvert === `> ${policy}` || (!hasAdvertLoc && gpsAdvert?.startsWith('Unknown command'));
  return [
    `set lat ${degrees(north)}`,
    `set lon ${degrees(east)}`,
    ...(isSet ? [] : [`${hasAdvertLoc ? 'set advert.loc' : 'gps advert'} ${policy}`]),
  ];
}

const degrees = (value: number): string => (Math.round(value * 1e5) / 1e5).toFixed(5);

/** One line where there is a value. */
function line(command: string, value: string | number | null | undefined): string[] {
  return value === null || value === undefined || value === ''
    ? []
    : [`${command} ${typeof value === 'number' ? plain(value) : value}`];
}

/** In plain decimal, without an exponent (SET-05). */
function plain(value: number): string {
  const text = String(value);
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error(`not a plain number: ${text}`);
  return text;
}

/** Null is none, also where the place has no region of the level (CTRY-65, SET-33). */
export function defaultRegionOf(
  setting: string,
  regions: Region[],
  { country }: Location,
): string | null {
  if (setting === 'none') return null;
  if (setting === 'country') return country.file.tag;
  const isAllowed = country.file.levels.some(({ id, default: can }) => id === setting && can);
  if (!isAllowed) return null;
  const own = regions.find(
    (region) =>
      region.country === country.file.id && region.level === setting && region.why.kind !== 'near',
  );
  return own?.name ?? null;
}
