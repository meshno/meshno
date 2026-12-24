// The review of a running repeater: one row for each group of settings, with what it has, what it
// becomes, its tick and the lines it sends (chapter 07, "Review" and "Sending"). The lines are
// CMD-01's, made by `linesFor`; here each is put in its row and compared with what was read.
import type { Refusal } from './commands';
import { isAtLeast, type Release } from './firmware';
import type { Changed } from './settings';
import { delayTexts } from './timing';

export type RowId =
  | 'timing'
  | 'regions'
  | 'defaultRegion'
  | 'unscoped'
  | 'routing'
  | 'adverts'
  | 'radio'
  | 'position'
  | 'name'
  | 'ownerInfo'
  | 'adminPassword'
  | 'power'
  | 'dutyCycle'
  | 'powerSaving'
  | 'hopLimits'
  | 'receiver';

/** In the order of MESH-80 to MESH-91, with timing first. */
export const ROWS: readonly RowId[] = [
  'timing',
  'regions',
  'defaultRegion',
  'unscoped',
  'routing',
  'adverts',
  'radio',
  'position',
  'name',
  'ownerInfo',
  'adminPassword',
  'power',
  'dutyCycle',
  'powerSaving',
  'hopLimits',
  'receiver',
];

/** Why a row cannot be sent as it is. */
export type Blocked =
  /** Another of the user's values is wrong, so no line is made. */
  | 'settings'
  /** Not read, and MeshNO does not send a value compared with nothing (MESH-63). */
  | 'unread'
  /** Its frequency, bandwidth or spreading factor are not its country's: USB (MESH-94). */
  | 'channel'
  /** Came in 1.16 (MESH-03). */
  | 'version'
  | 'name'
  | 'ownerInfo'
  | 'adminPassword'
  /** Too many, or a name added by hand that is wrong (REG-17, REG-18). */
  | 'regions'
  /** Waits for the regions row (MESH-95). */
  | 'regionsFirst'
  /** From GPS needs `gps advert` answered (MESH-96). */
  /** A line longer than the mesh carries (CMD-05). */
  | 'line'
  /** Delays by hand that are not valid (TIME-13, SET-15). */
  | 'timing';

/** One line of a row, and the value it is compared with. */
export interface Item {
  line: string;
  /** What was read: undefined not read, null unanswered. */
  now: string | null | undefined;
  /** It changes something, and is sent if the row is ticked. */
  sends: boolean;
}

export interface Row {
  id: RowId;
  items: Item[];
  /** What shows its value, read by MESH-61 or as MESH-62 lets the user ask, and the replies. */
  reads: { command: string; reply: string | null | undefined }[];
  /** Of those, what the user can still ask for: not read, or unanswered (MESH-62, MESH-68). */
  toRead: string[];
  /** A line would change something. */
  differs: boolean;
  ticked: boolean;
  /** What is sent for it, in CMD-01's order. */
  lines: string[];
  /** Only the radio restarts it (MESH-93). */
  restarts: boolean;
  /** Timing found from the neighbours when sending: tuning comes first (TIME-12, TIME-15). */
  tunes: boolean;
  blocked: Blocked | null;
}

/** `txdelay`, `direct.txdelay`, `rxdelay`. */
export type Delays = readonly [tx: number, direct: number, rx: number];

/**
 * Automatic, with what tuning found once it has; or by hand, null where they are not valid
 * (TIME-11 to TIME-13).
 */
export type Timing =
  { mode: 'auto'; found: Delays | null } | { mode: 'hand'; delays: Delays | null };

const DELAYS = ['set txdelay ', 'set direct.txdelay ', 'set rxdelay '] as const;
const DELAY_READS = ['get txdelay', 'get direct.txdelay', 'get rxdelay'];

/** Found: one decimal for the first two, the third without decimals when whole (TIME-04). */
function delayLines(timing: Timing): string[] | null {
  if (timing.mode === 'hand')
    return timing.delays && DELAYS.map((start, i) => `${start}${String(timing.delays?.[i])}`);
  return timing.found && foundLines(timing.found);
}

const foundLines = (found: Delays): string[] =>
  delayTexts(found).map((text, i) => `${DELAYS[i] ?? ''}${text}`);

export interface Reviewed {
  /** `linesFor`'s, over the mesh. */
  lines: readonly string[];
  refused: readonly Refusal[];
  /** Each reply by its command; null is unanswered. */
  values: ReadonlyMap<string, string | null>;
  /** The regions were read (REG-07). */
  isTableRead: boolean;
  release: Release;
  /** The contact's name (MESH-60). */
  name: string;
  /** What the user set: settings, and the rows they edited (MESH-63, MESH-92). */
  changed: Changed;
  edited: ReadonlySet<RowId>;
  /** The user's ticks; a row without one is ticked as MESH-80 to MESH-91 say. */
  ticks: ReadonlyMap<RowId, boolean>;
  timing: Timing;
}

/** For each line, by how it starts: its row, the command that reads it, and the setting. */
const LINES: [start: string, row: RowId, read: string | null, setting: keyof Changed | null][] = [
  ['set radio ', 'radio', 'get radio', null],
  ['set dutycycle ', 'dutyCycle', 'get dutycycle', 'dutyCycle'],
  ['set tx ', 'power', 'get tx', 'txPower'],
  ['set agc.reset.interval ', 'receiver', 'get agc.reset.interval', 'agcResetInterval'],
  ['set radio.fem.rxgain ', 'receiver', 'get radio.fem.rxgain', 'femRxGain'],
  ['set radio.rxgain ', 'receiver', 'get radio.rxgain', 'rxGain'],
  ['set path.hash.mode ', 'routing', 'get path.hash.mode', null],
  ['set loop.detect ', 'routing', 'get loop.detect', 'loopDetect'],
  ['set multi.acks ', 'routing', 'get multi.acks', 'multiAcks'],
  ['set flood.max.unscoped ', 'unscoped', 'get flood.max.unscoped', null],
  ['set flood.max.advert ', 'hopLimits', 'get flood.max.advert', 'floodMaxAdvert'],
  ['set flood.max ', 'hopLimits', 'get flood.max', 'floodMax'],
  ['set advert.interval ', 'adverts', 'get advert.interval', null],
  ['set flood.advert.interval ', 'adverts', 'get flood.advert.interval', null],
  ['set name ', 'name', null, null],
  ['set lat ', 'position', 'get lat', null],
  ['set lon ', 'position', 'get lon', null],
  ['gps ', 'position', null, null],
  ['set owner.info ', 'ownerInfo', 'get owner.info', null],
  ['password ', 'adminPassword', null, null],
  ['set txdelay ', 'timing', 'get txdelay', null],
  ['set direct.txdelay ', 'timing', 'get direct.txdelay', null],
  ['set rxdelay ', 'timing', 'get rxdelay', null],
  ['region default ', 'defaultRegion', null, null],
  ['region ', 'regions', null, null],
  ['powersaving ', 'powerSaving', 'powersaving', 'powerSaving'],
  ['reboot', 'radio', null, null],
];

/** Not sent over the mesh: `set repeat` (MESH-04) and the guest password (MESH-102). */
const LEFT_OUT = ['set repeat ', 'set guest.password '];

/** What shows each row's value: read by MESH-61, and what the user can ask for (MESH-62). */
const READS: Partial<Record<RowId, { read?: string[]; asked?: string[] }>> = {
  timing: { asked: DELAY_READS },
  unscoped: { read: ['get flood.max.unscoped'] },
  routing: { read: ['get path.hash.mode'], asked: ['get loop.detect', 'get multi.acks'] },
  adverts: { read: ['get advert.interval', 'get flood.advert.interval'] },
  radio: { read: ['get radio'] },
  position: { asked: ['get lat', 'get lon'] },
  ownerInfo: { asked: ['get owner.info'] },
  power: { asked: ['get tx', 'board'] },
  dutyCycle: { asked: ['get dutycycle'] },
  powerSaving: { asked: ['powersaving'] },
  hopLimits: { asked: ['get flood.max', 'get flood.max.advert'] },
  receiver: { asked: ['get agc.reset.interval', 'get radio.rxgain', 'get radio.fem.rxgain'] },
};

/** MESH-03: what came with a release is not asked of an older one. */
function isAskable(command: string, release: Release): boolean {
  if (command === 'get flood.max.unscoped' || command === 'get flood.max.advert')
    return isAtLeast(release, SINCE_1_16);
  if (command === 'get radio.fem.rxgain') return isAtLeast(release, SINCE_1_17);
  return true;
}

/** Rows whose value MeshNO suggests, ticked at first when they differ (MESH-80 to MESH-87). */
const SUGGESTED: readonly RowId[] = [
  'timing',
  'regions',
  'defaultRegion',
  'unscoped',
  'routing',
  'adverts',
  'radio',
  'position',
];

/** Of the routing row, only the path hash is suggested; the others are the repeater's (MESH-83). */
const OWN = ['set loop.detect ', 'set multi.acks '];

const SINCE_1_16: Release = [1, 16, 0];
const SINCE_1_17: Release = [1, 17, 0];

/** What a reply holds: after `> `, without a duty cycle's `%`. */
export function valueOf(reply: string): string {
  return reply.replace(/^> ?/, '').replace(/%$/, '').trim();
}

/**
 * Whether a line sets what was read: numbers as numbers, to the decimals the line gives (MESH-64);
 * the radio part by part.
 */
export function isSame(line: string, read: string, start: string): boolean {
  const wanted = line.slice(start.length).split(',');
  const had = valueOf(read).split(',');
  return wanted.length === had.length && wanted.every((part, i) => isSamePart(part, had[i] ?? ''));
}

function isSamePart(wanted: string, had: string): boolean {
  if (!/^-?\d+(\.\d+)?$/.test(wanted) || !/^-?\d+(\.\d+)?$/.test(had)) return wanted === had;
  const decimals = wanted.split('.')[1]?.length ?? 0;
  return Number(had).toFixed(decimals) === Number(wanted).toFixed(decimals);
}

/** The rows, each with its lines; `send` is what goes, in MESH-110's order. */
export function review(input: Reviewed): { rows: Row[]; send: string[] } {
  const items = new Map<RowId, (Item & { start: string })[]>(ROWS.map((id) => [id, []]));
  // The delays are the timing row's, in their place; none until tuning found them (TIME-66).
  const delays = delayLines(input.timing);
  const all = input.lines.flatMap((line) => {
    const i = DELAYS.findIndex((start) => line.startsWith(start));
    return i < 0 ? [line] : delays?.[i] === undefined ? [] : [delays[i]];
  });
  for (const line of all) {
    if (LEFT_OUT.some((start) => line.startsWith(start))) continue;
    const found = LINES.find(([start]) => line.startsWith(start));
    if (!found) continue;
    const [start, row, read, setting] = found;
    if (line === 'region save') continue;
    const now = read === null ? undefined : input.values.get(read);
    items.get(row)?.push({ line, now, start, sends: sends(input, row, line, start, now, setting) });
  }
  const rows = ROWS.map((id) => rowOf(input, id, items.get(id) ?? []));
  // MESH-95: the default region waits while the regions differ and are not ticked.
  const regions = rows.find(({ id }) => id === 'regions');
  const fallback = rows.find(({ id }) => id === 'defaultRegion');
  if (regions && fallback && regions.differs && !regions.ticked && fallback.blocked === null) {
    fallback.blocked = 'regionsFirst';
    fallback.lines = [];
    fallback.ticked = false;
  }
  return { rows, send: sendOrder(all, rows) };
}

/** Whether a line changes something, by what was read and what the user set (MESH-63). */
function sends(
  input: Reviewed,
  row: RowId,
  line: string,
  start: string,
  now: string | null | undefined,
  setting: keyof Changed | null,
): boolean {
  if (row === 'regions' || row === 'defaultRegion') return input.isTableRead;
  if (row === 'name') return line.slice(start.length) !== input.name;
  if (row === 'adminPassword') return true;
  // By hand all three go; found, none if all three were read and are those found (TIME-13, TIME-64).
  if (row === 'timing') return input.timing.mode === 'hand' || !areDelaysRead(input);
  if (line === 'reboot') return false;
  // MESH-03: these came in 1.16 and 1.17.
  if (start === 'set flood.max.advert ' && !isAtLeast(input.release, SINCE_1_16)) return false;
  if (start === 'set radio.fem.rxgain ' && !isAtLeast(input.release, SINCE_1_17)) return false;
  // MESH-97: a gain only to a repeater that answered it.
  if (start.endsWith('rxgain ') && now !== '> on' && now !== '> off') return false;
  // MESH-87: its lines are there only where the user moved the place. Read, they are compared.
  if (row === 'position') {
    const pair = input.lines.filter((one) => /^set l(at|on) /.test(one));
    const differs = pair.some((one) => {
      const reply = input.values.get(one.startsWith('set lat ') ? 'get lat' : 'get lon');
      return !reply?.startsWith('> ') || !isSame(one, reply, one.slice(0, 8));
    });
    return start === 'gps ' || line.startsWith('set l') ? differs : false;
  }
  const isSet = setting !== null && setting in input.changed;
  const isSuggested = SUGGESTED.includes(row) && !OWN.includes(start);
  // MESH-89: owner info is not read unless asked; typed, it is sent.
  if (row === 'ownerInfo' && (now === undefined || now === null)) return input.edited.has(row);
  if (now === undefined || now === null) return isSet && row !== 'power';
  if (!isSet && !isSuggested && !input.edited.has(row)) return false;
  return !isSame(line, now, start);
}

/** All three delays read, and each the same as what would be sent (TIME-64). */
function areDelaysRead({ timing, values }: Reviewed): boolean {
  const lines = delayLines(timing);
  return lines !== null && areRead(lines, values);
}

/** Delays found are what was read, all three, to the decimals sent (TIME-64, MESH-64). */
export const areDelaysRight = (
  found: Delays,
  values: ReadonlyMap<string, string | null>,
): boolean => areRead(foundLines(found), values);

function areRead(lines: string[], values: ReadonlyMap<string, string | null>): boolean {
  return lines.every((line, i) => {
    const read = values.get(DELAY_READS[i] ?? '');
    return read?.startsWith('> ') === true && isSame(line, read, DELAYS[i] ?? '');
  });
}

function rowOf(input: Reviewed, id: RowId, items: (Item & { start: string })[]): Row {
  const { read = [], asked = [] } = READS[id] ?? {};
  const shown = [...read, ...asked].filter((command) => isAskable(command, input.release));
  const reads = shown.map((command) => ({ command, reply: input.values.get(command) }));
  const toRead = asked.filter(
    (command) => isAskable(command, input.release) && (input.values.get(command) ?? null) === null,
  );
  const blocked = blockedOf(input, id, items);
  const sending = blocked === null ? items.filter(({ sends: does }) => does) : [];
  // The radio's line comes with `reboot` (MESH-93).
  const lines = sending.map(({ line }) => line);
  if (lines.some((line) => line.startsWith('set radio '))) lines.push('reboot');
  // Automatic timing is a change until tuning finds that it is not (TIME-10, TIME-12).
  const isUntuned = id === 'timing' && input.timing.mode === 'auto' && input.timing.found === null;
  const differs = sending.length > 0 || isUntuned;
  const ticked = differs && (input.ticks.get(id) ?? isTickedAtFirst(input, id, items));
  return {
    id,
    items: items.map(({ line, now, sends: does }) => ({ line, now, sends: does })),
    reads,
    toRead,
    differs,
    ticked,
    lines: ticked ? lines : [],
    restarts: ticked && lines.includes('reboot'),
    tunes: ticked && isUntuned,
    blocked,
  };
}

function blockedOf(
  input: Reviewed,
  id: RowId,
  items: (Item & { start: string })[],
): Blocked | null {
  const { refused, values, release } = input;
  if (
    refused.some(
      (refusal) => !['name', 'ownerInfo', 'adminPassword', 'regions', 'line'].includes(refusal),
    )
  )
    return 'settings';
  if (id === 'timing' && input.timing.mode === 'hand' && input.timing.delays === null)
    return 'timing';
  if (id === 'name' && refused.includes('name')) return 'name';
  if (id === 'ownerInfo' && refused.includes('ownerInfo')) return 'ownerInfo';
  if (id === 'adminPassword' && refused.includes('adminPassword')) return 'adminPassword';
  if ((id === 'regions' || id === 'defaultRegion') && refused.includes('regions')) return 'regions';
  // A region line too long was left out, so none of them goes (CMD-05).
  if ((id === 'regions' || id === 'defaultRegion') && refused.includes('line')) return 'line';
  if ((id === 'regions' || id === 'defaultRegion') && !input.isTableRead) return 'unread';
  if (id === 'unscoped' && !isAtLeast(release, SINCE_1_16)) return 'version';
  if (id === 'radio') {
    const read = values.get('get radio');
    const line = items.find(({ start }) => start === 'set radio ')?.line;
    if (read === undefined || read === null) return 'unread';
    if (line && !isSameChannel(line, read)) return 'channel';
  }
  if (id === 'power' && !values.get('get tx')?.startsWith('> ') && 'txPower' in input.changed)
    return 'unread';
  return null;
}

/** MESH-94: frequency, bandwidth and spreading factor as read are the country's. */
function isSameChannel(line: string, read: string): boolean {
  const wanted = line.slice('set radio '.length).split(',').slice(0, 3);
  const had = valueOf(read).split(',').slice(0, 3);
  return wanted.length === 3 && wanted.every((part, i) => isSamePart(part, had[i] ?? ''));
}

/** MESH-80 to MESH-91's last column. */
function isTickedAtFirst(input: Reviewed, id: RowId, items: Item[]): boolean {
  if (input.edited.has(id)) return true;
  if (id === 'ownerInfo' || id === 'adminPassword') return input.edited.has(id);
  // MESH-65: a value read that is not valid here is shown, and its row not ticked.
  if (
    items.some(
      ({ now }) =>
        now !== undefined && now !== null && !now.startsWith('> ') && !/^(on|off)$/.test(now),
    )
  )
    return false;
  return SUGGESTED.includes(id);
}

/**
 * MESH-110: CMD-01's order without `set repeat`, `powersaving`, `password`, `set tx`, `set radio`
 * and `reboot` moved last in that order; `region save` after the regions, if any of them go (REG-26).
 */
function sendOrder(all: readonly string[], rows: Row[]): string[] {
  const chosen = new Set(rows.flatMap(({ lines }) => lines));
  const LAST = ['powersaving ', 'password ', 'set tx ', 'set radio ', 'reboot'];
  const rank = (line: string): number => LAST.findIndex((start) => line.startsWith(start));
  const lines = all.filter((line) => chosen.has(line));
  if (lines.some((line) => line.startsWith('region '))) {
    const last = lines.findLastIndex((line) => line.startsWith('region '));
    lines.splice(last + 1, 0, 'region save');
  }
  return [
    ...lines.filter((line) => rank(line) < 0),
    ...lines.filter((line) => rank(line) >= 0).sort((a, b) => rank(a) - rank(b)),
  ];
}
