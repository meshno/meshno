// The first part of a run: the neighbours asked for in rounds, or the table read once, before
// anything is sent (chapter 08, "Tuning" and "Reading the table"). Unproven on a radio.
import { PAGE, readPage, type Neighbour } from '../domain/timing';
import { Lost, Stopped } from './companion';
import { stopIf, type Entry, type Reading, type Session } from './mesh';
import type { Clock } from './usb';

/** At least two rounds, at most four (TIME-37). */
const ROUNDS = 4;
const LEAST_ROUNDS = 2;
/** `discover.neighbors` at most twice for a round (TIME-33). */
const DISCOVERS = 2;
/** A reading is tried four times in all, this far apart, ms (TIME-53, TIME-55). */
const AGAIN_MS = [500, 1000, 2000];
/**
 * Where each round ends on the bar: most runs have two, so they fill most of it, and a third or
 * fourth never makes it go back (TIME-40).
 */
const ROUND_ENDS = [0.4, 0.8, 0.9, 1];

export interface Progress {
  /** From 1; 0 when the table is only read. */
  round: number;
  /** Seconds of silence left, or null outside it. */
  silenceLeft: number | null;
  /** In the table, by key. */
  found: number;
  /** Of the whole of tuning, 0 to 1; never less than before (TIME-40). */
  done: number;
}

export type TuneEnd =
  | { end: 'found'; neighbours: Neighbour[] }
  /** Tuning failed: `discover.neighbors` refused or not answered, or no reading (TIME-41, TIME-52). */
  | { end: 'failed'; why: 'discover' | 'reading'; neighbours: Neighbour[] | null }
  | { end: 'stopped' }
  | { end: 'lost' };

export interface Tuned {
  /** Ask first (TIME-20, TIME-21), with the silence, s (TIME-35). */
  asks: boolean;
  silence: number;
  clock: Clock;
  /** Stop: the whole run ends (TIME-39). */
  signal: AbortSignal;
  /** Stop asking: the round is given up, and the table read once (TIME-38). */
  stopAsking: AbortSignal;
  progress: (progress: Progress) => void;
}

/** TIME-30 to TIME-41. */
export async function tune(session: Session, tuned: Tuned): Promise<TuneEnd> {
  const { asks, silence, clock, signal, stopAsking, progress } = tuned;
  /** Read afresh: the user may stop asking during any wait. */
  const isAsking = (): boolean => !stopAsking.aborted;
  /** As the last reading held it. */
  const last: { table: Neighbour[] | null } = { table: null };
  let done = 0;
  const tell = (round: number, silenceLeft: number | null, part: number): void => {
    const from = ROUND_ENDS[round - 2] ?? 0;
    const to = ROUND_ENDS[round - 1] ?? 1;
    done = Math.max(done, asks ? from + (to - from) * part : part);
    progress({ round, silenceLeft, found: last.table?.length ?? 0, done });
  };
  const read = async (round: number): Promise<Neighbour[] | null> => {
    // A reading is the last part of a round; a table read alone is all of it, from 0 by its pages.
    const base = asks ? 0.95 : 0;
    tell(round, null, base);
    const reading = await readNeighbours(
      session,
      clock,
      signal,
      last.table?.length ?? null,
      (have, total) => {
        tell(round, null, base + (1 - base) * 0.9 * (total > 0 ? have / total : 0));
      },
    );
    if (reading !== 'same' && reading !== null) last.table = reading;
    tell(round, null, 1);
    return reading === null ? null : last.table;
  };
  try {
    session.resetRecoveries();
    if (!asks) {
      const once = await read(0);
      return once ? { end: 'found', neighbours: once } : failed('reading', last.table);
    }
    for (let round = 1; round <= ROUNDS; round++) {
      if (!isAsking()) break;
      tell(round, null, 0.02);
      if (!(await discover(session))) {
        // TIME-41: the rounds end; without a table, it is read once, and tuning has failed.
        if (last.table) break;
        const once = await read(round);
        return failed('discover', once);
      }
      for (let left = silence; left > 0 && isAsking(); left--) {
        tell(round, left, 0.05 + (0.85 * (silence - left)) / silence);
        await waitEither(clock, 1000, signal, stopAsking);
      }
      stopIf(signal);
      const before = new Set((last.table ?? []).map(({ key }) => key));
      const wasRead = last.table !== null;
      const now = await read(round);
      if (!now) return failed('reading', last.table);
      // The first reading is not "found" (TIME-37).
      const isNew = wasRead && now.some(({ key }) => !before.has(key));
      if (!isAsking() || (round >= LEAST_ROUNDS && !isNew)) break;
    }
    // Asking stopped in a round ends its silence, so what is there was read once (TIME-38).
    return { end: 'found', neighbours: last.table ?? [] };
  } catch (error) {
    if (error instanceof Stopped) return { end: 'stopped' };
    if (error instanceof Lost) return { end: 'lost' };
    throw error;
  }
}

function failed(why: 'discover' | 'reading', neighbours: Neighbour[] | null): TuneEnd {
  return { end: 'failed', why, neighbours };
}

/** Sent at most twice; whether it was answered `OK` (TIME-33, TIME-41). */
async function discover(session: Session): Promise<boolean> {
  for (let i = 0; i < DISCOVERS; i++) {
    const reply = await session.ask('discover.neighbors', { isOnce: true });
    if (reply !== null) return reply.startsWith('OK');
  }
  return false;
}

/**
 * One reading of the table, page after page, as one line of the history (TIME-50 to TIME-56).
 * `held` is how many the last reading held; the same total then means nobody new (TIME-54).
 */
async function readNeighbours(
  session: Session,
  clock: Clock,
  signal: AbortSignal,
  held: number | null,
  onPage: (have: number, total: number) => void = () => undefined,
): Promise<Neighbour[] | 'same' | null> {
  const reading: Reading = { page: 1, sendings: 0, held: null, failed: false };
  const entry: Entry = {
    command: 'neighbours',
    state: 'waiting',
    reply: null,
    snr: null,
    at: clock.now(),
    reading,
  };
  const changed = session.note(entry);
  const end = (state: Entry['state'], result: Neighbour[] | 'same' | null) => {
    entry.state = state;
    reading.failed = result === null;
    reading.held = result === null ? null : result === 'same' ? held : result.length;
    changed();
    return result;
  };
  let tries = 1;
  /** TIME-53: up to four in all, 0.5, 1 and 2 s apart. */
  const again = async (): Promise<boolean> => {
    if (tries >= 1 + AGAIN_MS.length) return false;
    await waitEither(clock, AGAIN_MS[tries - 1] ?? 0, signal, signal);
    tries++;
    return true;
  };
  let neighbours: Neighbour[] = [];
  let total = 0;
  try {
    for (;;) {
      const offset = neighbours.length;
      reading.page = Math.floor(offset / 10) + 1;
      changed();
      // Only the first page, the first time, forgets the path (TIME-52, TIME-53).
      const answer = await session.neighbours(offset, offset === 0 && tries === 1);
      reading.sendings += answer?.sendings ?? 4;
      if (!answer) {
        if (offset === 0 && tries === 1) return end('unanswered', null);
        if (await again()) continue;
        return end('unanswered', null);
      }
      const page = readPage(answer.data);
      const isFirst = offset === 0;
      /**
       * A failed reading (TIME-54): a total that is not the first page's, or smaller than held;
       * fewer entries than the total leaves for this page; or one already read, as the table
       * moved between pages.
       */
      const expected = page && Math.min(PAGE, (isFirst ? page.total : total) - offset);
      const keys = new Set(neighbours.map(({ key }) => key));
      const isBroken =
        page === null ||
        (isFirst ? held !== null && page.total < held : page.total !== total) ||
        page.neighbours.length < (expected ?? 0) ||
        page.neighbours.some(({ key }) => keys.has(key));
      if (isBroken) {
        neighbours = [];
        if (await again()) continue;
        return end('answered', null);
      }
      if (isFirst) {
        if (held !== null && page.total === held) return end('answered', 'same');
        // An empty first reading is believed after four (TIME-55).
        if (page.total === 0 && held === null && (await again())) continue;
        total = page.total;
      }
      neighbours = [...neighbours, ...page.neighbours];
      onPage(neighbours.length, total);
      if (neighbours.length >= total) return end('answered', neighbours.slice(0, total));
    }
  } catch (error) {
    end('unanswered', null);
    throw error;
  }
}

/** A wait that either signal ends at once; Stop then throws (TIME-38, TIME-39). */
async function waitEither(
  clock: Clock,
  ms: number,
  signal: AbortSignal,
  other: AbortSignal,
): Promise<void> {
  stopIf(signal);
  if (other.aborted) return;
  const done = new AbortController();
  try {
    await new Promise<void>((resolve) => {
      const listening = { once: true, signal: done.signal };
      signal.addEventListener(
        'abort',
        () => {
          resolve();
        },
        listening,
      );
      other.addEventListener(
        'abort',
        () => {
          resolve();
        },
        listening,
      );
      void clock.wait(ms).then(resolve);
    });
  } finally {
    // The listeners go with the wait.
    done.abort();
  }
  stopIf(signal);
}
