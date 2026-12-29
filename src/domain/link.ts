// The plan in the address, after `#` (chapter 05): written from what the user changed, and read
// back with every value checked. The place and limits are checked against their country by the page,
// once it is loaded (LINK-01, LINK-26).
import type { Place } from './geo';
import { REFUSED } from './names';
import { isCustomName } from './plan';
import type { Limits } from './regions';
import { hasControl, isValid, wrongChanges, type Changed } from './settings';

export type LinkTask = 'repeater' | 'companion' | 'update';

/** A repeater's steps after its first, which a link may open at (UI-25). */
export const LINK_STEPS = ['name', 'regions', 'send'] as const;
export type LinkStep = (typeof LINK_STEPS)[number];

/** What a link holds; nothing of LINK-13. */
export interface Link {
  task: LinkTask;
  /** Null is the first of its task. */
  step: LinkStep | null;
  at: Place | null;
  /** The place part typed; null where none was, and the suggestion stands (CTRY-54). */
  name: string | null;
  changed: Changed;
  /** Added by hand (REG-17). */
  regions: string[];
  limits: Limits;
  /** Channels with their regions (CHAN-43). */
  channelRegions: boolean;
}

/** A newer site's link (LINK-24), or one that fails, by its key where that is one of ours (LINK-03). */
export type Refusal = { kind: 'newer' } | { kind: 'wrong'; key: string | null };

const VERSION = 1;
const LONGEST = 8000;

/** The settings a link may hold, in the order written (chapter 05, "Format"). */
const SETTINGS = [
  'codingRate',
  'dutyCycle',
  'txPower',
  'agcResetInterval',
  'femRxGain',
  'rxGain',
  'pathHashMode',
  'loopDetect',
  'multiAcks',
  'floodMax',
  'floodMaxAdvert',
  'advertInterval',
  'floodAdvertHours',
  'unscoped',
  'unscopedHops',
  'defaultRegion',
  'powerSaving',
  'sharePosition',
] as const satisfies readonly (keyof Changed)[];
type LinkSetting = (typeof SETTINGS)[number];

const NUMBERS: readonly LinkSetting[] = [
  'codingRate',
  'dutyCycle',
  'txPower',
  'agcResetInterval',
  'pathHashMode',
  'multiAcks',
  'floodMax',
  'floodMaxAdvert',
  'advertInterval',
  'floodAdvertHours',
  'unscopedHops',
];

const isSetting = (key: string): key is LinkSetting => SETTINGS.some((one) => one === key);
const isLimit = (key: string): boolean =>
  key === 'limit.border' || /^limit\.[a-z]{2}\.[a-z][a-z0-9]*$/.test(key);

/** Which tasks a key belongs to; null is none of ours. */
function tasksOf(key: string): readonly LinkTask[] | null {
  if (key === 'step' || key === 'name' || key === 'regions' || isSetting(key)) return ['repeater'];
  if (key === 'channelRegions') return ['companion'];
  if (key === 'at' || isLimit(key)) return ['repeater', 'companion'];
  return null;
}

/** A plain decimal (SET-05). */
export const PLAIN = /^\d+(\.\d+)?$/;
const plain = (n: number): string =>
  Number.isInteger(n) ? String(n) : n.toFixed(5).replace(/0+$/, '');
/** Older links have a comma, at which many apps end a link in a text (LINK-22). */
const AT = /^(-?\d{1,2}\.\d{5})[_,](-?\d{1,3}\.\d{5})$/;

/** A name part as SET-04 and SET-52; its length depends on the place (CTRY-55). */
export const isNamePart = (name: string): boolean => !hasControl(name) && !REFUSED.test(name);

/** Only what the user changed, and only what is valid (LINK-25); no place, only the task (LINK-14). */
export function writeLink(link: Link): string {
  const head = `link=${String(VERSION)}&task=${link.task}`;
  if (link.task === 'update' || !link.at) return head;
  const fields: [string, string][] = [];
  if (link.task === 'repeater') {
    if (link.step) fields.push(['step', link.step]);
    if (link.name !== null && isNamePart(link.name)) fields.push(['name', link.name]);
    const wrong = new Set(wrongChanges(link.changed));
    for (const key of SETTINGS) {
      const value = link.changed[key];
      if (value === undefined || wrong.has(key)) continue;
      fields.push([
        key,
        value === null ? 'none' : typeof value === 'number' ? plain(value) : value,
      ]);
    }
    const regions = [...new Set(link.regions.filter(isCustomName))];
    if (regions.length > 0) fields.push(['regions', regions.join('.')]);
  }
  for (const [country, levels] of Object.entries(link.limits.levels ?? {})) {
    for (const [level, km] of Object.entries(levels ?? {})) {
      if (km !== undefined) fields.push([`limit.${country}.${level}`, plain(km)]);
    }
  }
  if (link.limits.border !== undefined) fields.push(['limit.border', plain(link.limits.border)]);
  if (link.task === 'companion' && !link.channelRegions) fields.push(['channelRegions', 'out']);
  const body = fields.map(([key, value]) => `&${key}=${encode(value)}`).join('');
  return `${head}${body}&at=${link.at.lat.toFixed(5)}_${link.at.lon.toFixed(5)}`;
}

/** Percent-encoded as UTF-8, with the marks that may end a link in a text (LINK-21). */
const encode = (value: string): string =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** A link as it stands after `#`, read whole or refused whole (LINK-03). */
export function readLink(text: string): Link | Refusal {
  const wrong = (key: string | null): Refusal => ({ kind: 'wrong', key });
  if (text.length > LONGEST) return wrong(null);
  const fields = text.split('&').map((field) => {
    const at = field.indexOf('=');
    return at < 0
      ? { key: field, raw: null }
      : { key: field.slice(0, at), raw: field.slice(at + 1) };
  });
  const [first, ...rest] = fields;
  if (first?.key !== 'link' || first.raw === null) return wrong(null);
  if (first.raw !== String(VERSION)) {
    return /^\d+$/.test(first.raw) && Number(first.raw) > VERSION
      ? { kind: 'newer' }
      : wrong('link');
  }
  const task = rest.find(({ key }) => key === 'task')?.raw;
  if (task !== 'repeater' && task !== 'companion' && task !== 'update') return wrong('task');

  const link: Link = {
    task,
    step: null,
    at: null,
    name: null,
    changed: {},
    regions: [],
    limits: {},
    channelRegions: true,
  };
  const seen = new Set<string>();
  for (const [i, { key, raw }] of rest.entries()) {
    if (seen.has(key)) return wrong(tasksOf(key) || key === 'task' ? key : null);
    seen.add(key);
    // `at` is last, and nothing stands without it (LINK-20, LINK-22).
    if ((key === 'at') !== (i === rest.length - 1) && rest.length > 1) {
      return wrong(key === 'at' ? key : 'at');
    }
    if (key === 'task') continue;
    const tasks = tasksOf(key);
    if (!tasks) return wrong(null);
    if (!tasks.includes(task) || raw === null) return wrong(key);
    // What parts a list is its own, so its names are decoded each (LINK-21).
    const parts = key === 'regions' ? raw.split(/[.,]/).map(decode) : [decode(raw)];
    if (parts.some((part) => part === null || hasControl(part))) return wrong(key);
    const value = parts.join(',');
    if (value === '' && key !== 'name') return wrong(key);
    if (key === 'regions') {
      const names = parts as string[];
      link.regions = names;
      if (!names.every(isCustomName) || new Set(names).size !== names.length) return wrong(key);
      continue;
    }
    if (!take(link, key, value)) return wrong(key);
  }
  return link;
}

/** Decoded once; text that cannot be is null (LINK-04). */
function decode(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** Puts one checked value in the link; false if it fails (LINK-01). */
function take(link: Link, key: string, value: string): boolean {
  if (key === 'at') {
    const [, lat, lon] = AT.exec(value) ?? [];
    if (lat === undefined || lon === undefined) return false;
    const place = { lat: Number(lat), lon: Number(lon) };
    if (Math.abs(place.lat) > 90 || Math.abs(place.lon) > 180) return false;
    link.at = place;
    return true;
  }
  if (key === 'step') {
    link.step = LINK_STEPS.find((step) => step === value) ?? null;
    return link.step !== null;
  }
  if (key === 'name') {
    link.name = value;
    return isNamePart(value);
  }
  if (key === 'channelRegions') {
    link.channelRegions = false;
    return value === 'out';
  }
  if (isLimit(key)) {
    if (!PLAIN.test(value)) return false;
    const km = Number(value);
    const [, country = '', level = ''] = key.split('.');
    if (key === 'limit.border') link.limits = { ...link.limits, border: km };
    else {
      const levels = link.limits.levels ?? {};
      link.limits = {
        ...link.limits,
        levels: { ...levels, [country]: { ...levels[country], [level]: km } },
      };
    }
    return true;
  }
  if (!isSetting(key)) return false;
  const setting = settingOf(key, value);
  if (setting === undefined) return false;
  link.changed = { ...link.changed, [key]: setting };
  return true;
}

/** A setting's value as chapter 04 has it, or undefined if it is not valid (SET-03). */
function settingOf(key: LinkSetting, value: string): Changed[LinkSetting] | undefined {
  if (key === 'defaultRegion') return /^[a-z][a-z0-9]*$/.test(value) ? value : undefined;
  if (key === 'floodAdvertHours' && value === 'key') return value;
  const typed =
    value === 'none' ? null : NUMBERS.includes(key) && PLAIN.test(value) ? Number(value) : value;
  return isValid(key, typed) ? typed : undefined;
}
