// Tuning a repeater's delays from the neighbours it hears (chapter 08): the silence while they
// answer, a page of the table as the repeater sends it, and which of them count.
import type { Hex } from './companion';

export interface Radio {
  /** kHz. */
  bandwidth: number;
  spreadingFactor: number;
  /** 5 to 8, for 4/5 to 4/8. */
  codingRate: number;
}

/** From `get radio`'s reply: frequency, bandwidth, spreading factor, coding rate. */
export function radioOf(reply: string): Radio | null {
  const [, bandwidth, spreadingFactor, codingRate] = reply
    .replace(/^> ?/, '')
    .split(',')
    .map(Number);
  if (bandwidth === undefined || spreadingFactor === undefined || codingRate === undefined)
    return null;
  if (![bandwidth, spreadingFactor, codingRate].every((n) => Number.isFinite(n) && n > 0))
    return null;
  return { bandwidth, spreadingFactor, codingRate };
}

/** The symbols of the preamble (`radiolib/RadioLibWrappers.h:56`). */
export const preambleOf = ({ spreadingFactor }: Pick<Radio, 'spreadingFactor'>): number =>
  spreadingFactor <= 8 ? 32 : 16;

/**
 * The time on air of a packet, ms, as RadioLib gives it: explicit header and checksum, a preamble
 * of 32 symbols at spreading factor 8 or less, else 16, and low data rate optimisation from 16 ms
 * symbols (TIME-36, `radiolib/RadioLibWrappers.h:56`).
 */
export function airtimeOf(
  bytes: number,
  { bandwidth, spreadingFactor: sf, codingRate }: Radio,
): number {
  const symbol = 2 ** sf / bandwidth;
  const low = symbol >= 16 ? 1 : 0;
  const preamble = preambleOf({ spreadingFactor: sf }) + 4.25;
  const payload =
    8 + Math.max(Math.ceil((8 * bytes - 4 * sf + 28 + 16) / (4 * (sf - 2 * low))) * codingRate, 0);
  return (preamble + payload) * symbol;
}

/** At most, s: the repeater drops answers after 60 s (`repeater:852`). */
const SILENCE_MOST = 60;

/** 41 times the airtime of 40 bytes at 4/8, in whole seconds, rounded up (TIME-35). */
export function silenceOf(radio: Radio): number {
  const airtime = airtimeOf(40, { ...radio, codingRate: 8 });
  return Math.min(Math.ceil((41 * airtime) / 1000), SILENCE_MOST);
}

/** Neighbours asked for at once: ten fit in a reply (TIME-50, `repeater:343-352`). */
export const PAGE = 10;
/** Of each key, bytes (TIME-50). */
export const KEY_BYTES = 8;

export interface Neighbour {
  /** Its first eight bytes. */
  key: Hex;
  /** By the repeater's clock, s. */
  heardAgo: number;
  /** dB. */
  snr: number;
}

export interface Page {
  /** How many the repeater holds. */
  total: number;
  neighbours: Neighbour[];
}

/**
 * A page as the repeater sends it: how many it holds and how many follow, two bytes each, then each
 * with its key, how long ago it was heard in four bytes, and its SNR × 4 (`repeater:340-370`).
 */
export function readPage(data: Uint8Array): Page | null {
  if (data.length < 4) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const total = view.getUint16(0, true);
  const count = view.getUint16(2, true);
  const size = KEY_BYTES + 5;
  if (data.length < 4 + count * size || count > total) return null;
  const neighbours = Array.from({ length: count }, (_, i) => {
    const at = 4 + i * size;
    const key = Array.from(data.subarray(at, at + KEY_BYTES), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    return {
      key,
      heardAgo: view.getUint32(at + KEY_BYTES, true),
      snr: view.getInt8(at + KEY_BYTES + 4) / 4,
    };
  });
  return { total, neighbours };
}

/** Heard within 4 days, above 0 dB (TIME-57). */
const COUNTS_FOR = 4 * 24 * 3600;

/** Why one does not count, or null where it does (TIME-57, TIME-61). */
export function whyNot({ heardAgo, snr }: Neighbour): 'old' | 'weak' | 'both' | null {
  const isOld = heardAgo > COUNTS_FOR;
  const isWeak = snr <= 0;
  if (isOld && isWeak) return 'both';
  if (isOld) return 'old';
  if (isWeak) return 'weak';
  return null;
}

/** Up for 24 hours or more, a repeater may have heard every neighbour (TIME-20). */
const DAY = 24 * 3600;

/**
 * Whether to ask the neighbours first: always where it has been up less than a day or that is not
 * known; else a tick, on while up no longer than the highest `floodAdvertHours` (TIME-20, TIME-21).
 */
export function asksFirst(
  upSeconds: number | null,
  floodAdvertHours: number | readonly [number, number],
): { always: true } | { always: false; ticked: boolean } {
  if (upSeconds === null || upSeconds < DAY) return { always: true };
  return { always: false, ticked: upSeconds <= highestOf(floodAdvertHours) * 3600 };
}

/** A range of flood advert hours by its top (TIME-21). */
export const highestOf = (floodAdvertHours: number | readonly [number, number]): number =>
  typeof floodAdvertHours === 'number' ? floodAdvertHours : floodAdvertHours[1];

/** The most of each delay (SET-15). */
const MOST = [2, 2, 20] as const;

/**
 * Delays typed by hand, a decimal comma taken as a point; null unless all three are numbers within
 * SET-15 (TIME-13).
 */
export function delaysOf(typed: readonly string[]): readonly [number, number, number] | null {
  const values = typed.map((text) =>
    text.trim() === '' ? NaN : Number(text.trim().replace(',', '.')),
  );
  if (values.length !== 3 || values.some((value, i) => !(value >= 0 && value <= (MOST[i] ?? 0))))
    return null;
  const [tx = 0, direct = 0, rx = 0] = values;
  return [tx, direct, rx];
}

/** One decimal for `txdelay` and `direct.txdelay`, `rxdelay` without decimals when whole (TIME-04). */
export const delayTexts = ([tx, direct, rx]: readonly [number, number, number]): [
  string,
  string,
  string,
] => [tx.toFixed(1), direct.toFixed(1), String(rx)];
