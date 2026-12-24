// A run to a new repeater on USB, steps 2 to 7 of chapter 06, over a port that is open. The port
// and the clock are passed in, so that the run can be tested on a simulated repeater.
import { isAtLeast, readVersion, type Release, type Version } from '../domain/firmware';
import { judge, type Verdict } from '../domain/replies';
import { encode, Replies } from '../domain/serial';
import { readTable, type Table } from '../domain/table';

export interface Port {
  /** Rejects when the connection is lost. */
  write(bytes: Uint8Array): Promise<void>;
  /** Text as it comes; null when the connection is lost. */
  listen(heard: (text: string | null) => void): void;
}

export interface Clock {
  now(): number;
  wait(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** What step 4 read (USB-21, USB-22, USB-27, USB-47). */
export interface Read {
  version: Version;
  board: string;
  /** What `get tx` answered, in dBm. */
  tx: number;
  publicKey: string | null;
  gpsAdvert: string | null;
  table: Table;
}

/** `answered` is a reading's reply; lines that change it are judged (USB-32). */
export type State = Verdict | 'answered' | 'waiting' | 'unanswered' | 'written';

export interface Entry {
  command: string;
  state: State;
  reply: string | null;
}

export interface Run {
  port: Port;
  clock: Clock;
  /** The regions of the place and those added by hand, for reading the table (REG-05). */
  wanted: string[];
  /** Step 5: the questions and the block made for what was read, or null where the page stops. */
  decide: (read: Read) => Promise<string[] | null>;
  /** The log, each time it changes (USB-36). */
  report: (log: Entry[]) => void;
  /** The user's cancel or stop (USB-15, UI-54). */
  signal: AbortSignal;
  /** The seconds since 1970 to set its clock to (USB-31). */
  seconds: () => number;
  /** Once, when it has not answered `ver` for 6 s (USB-15). */
  waiting: () => void;
}

/** Why nothing was changed: no version, one too old or unknown, or not a repeater. */
export type Refusal = 'silent' | 'old' | 'unknown' | 'role';

/** `error` is a fault of the page's own, logged to the console. */
export type Why = 'unanswered' | 'refused' | 'lost' | 'cancelled' | 'decided' | 'line' | 'error';

export type Outcome =
  | { end: 'refused'; why: Refusal; found: string | null; log: Entry[] }
  | {
      end: 'stopped';
      why: Why;
      /** The line it stopped at, where there is one. */
      line: string | null;
      /** Power saving was turned off and may still be (USB-25). */
      mayBeOff: boolean;
      log: Entry[];
    }
  | {
      end: 'sent';
      read: Read;
      /** The table read again after `region save`; null where none was sent, `unread` where it did not answer (REG-29). */
      table: Table | 'unread' | null;
      log: Entry[];
    };

/** The oldest release a run takes (USB-17). */
const OLDEST: Release = [1, 16, 0];
const ANSWER_MS = 8000;
const VER_MS = 2000;
const WAITING_MS = 6000;
const START_MS = 150_000;

class Stop extends Error {
  constructor(
    readonly why: Why,
    readonly line: string | null = null,
  ) {
    super(why);
  }
}

class Refused extends Error {
  constructor(
    readonly why: Refusal,
    readonly found: string | null = null,
  ) {
    super(why);
  }
}

/** Runs steps 2 to 7. The caller opens the port before and closes it after (USB-37). */
export async function run(options: Run): Promise<Outcome> {
  const talk = new Talk(options);
  /** Where power saving was found: on, off, or not known. */
  let powerSaving: boolean | null = false;
  let isSending = false;
  try {
    const version = await waitForVersion(talk, options);
    const role = (await talk.need('get role')).reply.trim();
    if (role !== '> repeater') throw new Refused('role', role);
    powerSaving = await readPowerSaving(talk);
    if (powerSaving !== false) await turnOff(talk);
    const read = await readAll(talk, version, options.wanted);
    const lines = await talk.unlessLost(options.decide(read));
    if (lines === null) throw new Stop('decided');
    if (options.signal.aborted) throw new Stop('cancelled');
    const last = lines.slice(-2);
    if (!last[0]?.startsWith('powersaving ') || last[1] !== 'reboot') throw new Stop('line');
    const sent = [`time ${String(options.seconds())}`, ...lines.slice(0, -2)];
    const bad = [...sent, ...last].find((line) => encode(line) === null);
    if (bad !== undefined) throw new Stop('line', bad);
    isSending = true;
    const table = await send(talk, sent, options.wanted);
    await talk.writeTogether(last);
    return { end: 'sent', read, table, log: talk.log };
  } catch (error) {
    if (error instanceof Refused) {
      return { end: 'refused', why: error.why, found: error.found, log: talk.log };
    }
    // A fault of the page's own still leaves the repeater as it was found, where it can.
    if (!(error instanceof Stop)) console.error(error);
    const stop = error instanceof Stop ? error : new Stop('error');
    const isAsFound = powerSaving === false || (!isSending && (await restore(talk, powerSaving)));
    return {
      end: 'stopped',
      why: stop.why,
      line: stop.line,
      mayBeOff: !isAsFound,
      log: talk.log,
    };
  }
}

/** USB-15 to USB-19, FW-07. */
async function waitForVersion(talk: Talk, { clock, waiting }: Run): Promise<Version> {
  const start = clock.now();
  let hasSaid = false;
  for (;;) {
    const reply = await talk.quietly('ver', VER_MS);
    const version = reply === null ? null : readVersion(reply);
    if (reply !== null && version) {
      talk.note('ver', reply);
      const { release } = version;
      if (release === 'unknown') throw new Refused('unknown', version.shown);
      if (release === 'old' || !isAtLeast(release, OLDEST)) throw new Refused('old', version.shown);
      return version;
    }
    // A reply that is no version came early: the next is not sent at once.
    if (reply !== null) await clock.wait(VER_MS);
    const waited = clock.now() - start;
    if (waited >= START_MS) throw new Refused('silent');
    if (waited >= WAITING_MS && !hasSaid) {
      hasSaid = true;
      waiting();
    }
  }
}

/** USB-24: on, off, or null where the answer is none or another. */
async function readPowerSaving(talk: Talk): Promise<boolean | null> {
  const { reply } = await talk.ask('powersaving');
  const word = reply?.trim().toLowerCase();
  // Anything but on or off is not known, and so treated as on (README, "Rules", 5).
  return word === 'off' ? false : word === 'on' ? true : null;
}

/** USB-24: not answered as done, the run stops. */
async function turnOff(talk: Talk): Promise<void> {
  if ((await talk.need('powersaving off', true)).state !== 'done') {
    throw new Stop('refused', 'powersaving off');
  }
}

/** USB-25: whether it is as it was found. Sent also after a cancel. */
async function restore(talk: Talk, powerSaving: boolean | null): Promise<boolean> {
  if (powerSaving !== true) return false;
  try {
    const { state } = await talk.ask('powersaving on', { isCancellable: false, isJudged: true });
    return state === 'done';
  } catch {
    return false;
  }
}

/** Step 4. */
async function readAll(talk: Talk, version: Version, wanted: string[]): Promise<Read> {
  const board = (await talk.need('board')).reply.trim();
  // The firmware prints it as a signed whole number (`CommonRadioPrefs.cpp:138`).
  const tx = /^> (-?\d+)$/.exec((await talk.need('get tx')).reply.trim())?.[1];
  if (tx === undefined) throw new Stop('unanswered', 'get tx');
  const key = (await talk.ask('get public.key')).reply?.trim() ?? '';
  const publicKey = /^> ([0-9A-Fa-f]{64})$/.exec(key)?.[1] ?? null;
  const gpsAdvert = (await talk.ask('gps advert')).reply?.trim() ?? null;
  const table = await readTable(talk.reader, wanted);
  // REG-07: over USB, the run stops.
  if ('unanswered' in table) throw new Stop('unanswered', table.unanswered);
  return { version, board, tx: Number(tx), publicKey, gpsAdvert, table };
}

/** Step 6, with SET-61 and REG-29. */
async function send(
  talk: Talk,
  lines: string[],
  wanted: string[],
): Promise<Table | 'unread' | null> {
  let table: Table | 'unread' | null = null;
  for (const line of lines) {
    const { state } = await talk.need(line, true);
    if (state === 'refused') throw new Stop('refused', line);
    if (line === 'region save' && state === 'done') {
      // Not read again, it is said, and the restart still applies what was sent.
      const again = await readTable(talk.reader, wanted);
      table = 'unanswered' in again ? 'unread' : again;
    }
  }
  return table;
}

interface Asking {
  /** Not after a cancel: USB-25. */
  isCancellable?: boolean;
  /** By the table under USB-32. */
  isJudged?: boolean;
}

/** One command at a time, with the log (USB-10 to USB-14). */
class Talk {
  readonly log: Entry[] = [];
  readonly #replies = new Replies();
  readonly #port: Port;
  readonly #clock: Clock;
  readonly #report: Run['report'];
  readonly #signal: AbortSignal;
  #heard: ((reply: string | null) => void) | null = null;
  #isLost = false;
  #onLost: () => void = () => undefined;
  readonly #lost = new Promise<void>((resolve) => {
    this.#onLost = resolve;
  });

  constructor({ port, clock, report, signal }: Run) {
    this.#port = port;
    this.#clock = clock;
    this.#report = report;
    this.#signal = signal;
    port.listen((text) => {
      if (text === null) {
        this.#isLost = true;
        this.#onLost();
        this.#heard?.(null);
        return;
      }
      const reply = this.#replies.read(text);
      if (reply !== null) this.#heard?.(reply);
    });
  }

  /** The reply and its state, sent once more if unanswered; null if neither is (USB-13, USB-14). */
  async ask(
    command: string,
    { isCancellable = true, isJudged = false }: Asking = {},
  ): Promise<{ reply: string | null; state: State }> {
    for (const isAgain of [false, true]) {
      const entry: Entry = { command, state: 'waiting', reply: null };
      this.log.push(entry);
      this.#tell();
      let reply: string | null;
      try {
        reply = await this.#once(command, ANSWER_MS, isCancellable);
      } catch (error) {
        // Cut off by a cancel or a loss: it was written, and no answer came.
        entry.state = 'unanswered';
        this.#tell();
        throw error;
      }
      entry.state =
        reply === null ? 'unanswered' : isJudged ? judge(command, reply, isAgain) : 'answered';
      entry.reply = reply;
      this.#tell();
      if (reply !== null) return { reply, state: entry.state };
    }
    return { reply: null, state: 'unanswered' };
  }

  /** A reply that is needed: unanswered, the run stops. */
  async need(command: string, isJudged = false): Promise<{ reply: string; state: State }> {
    const { reply, state } = await this.ask(command, { isJudged });
    if (reply === null) throw new Stop('unanswered', command);
    return { reply, state };
  }

  /** For reading the region table (REG-01 to REG-06). */
  readonly reader = async (command: string): Promise<string | null> =>
    (await this.ask(command)).reply;

  /** Once, and not logged: `ver` while it starts. */
  quietly(command: string, ms: number): Promise<string | null> {
    return this.#once(command, ms, true);
  }

  /** Logs a reply that came quietly. */
  note(command: string, reply: string): void {
    this.log.push({ command, state: 'answered', reply });
    this.#tell();
  }

  /** USB-26: in one write, and no reply awaited; the connection may go with the restart. */
  async writeTogether(lines: string[]): Promise<void> {
    if (this.#isLost) throw new Stop('lost', lines[0] ?? null);
    const bytes = new TextEncoder().encode(lines.map((line) => `${line}\r`).join(''));
    // The restart is not waited for, but the write is: one that fails or never ends did not arrive.
    const isWritten = await Promise.race([
      this.#port.write(bytes).then(
        () => true,
        () => false,
      ),
      this.#clock.wait(ANSWER_MS).then(() => false),
    ]);
    if (!isWritten) throw new Stop('lost', lines[0] ?? null);
    for (const command of lines) this.log.push({ command, state: 'written', reply: null });
    this.#tell();
  }

  /** What step 5 gives, unless the connection is lost first (USB-35). */
  unlessLost<T>(waited: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      waited.then(resolve, reject);
      this.#lost.then(() => {
        reject(new Stop('lost'));
      }, reject);
    });
  }

  #tell(): void {
    this.#report(this.log.map((entry) => ({ ...entry })));
  }

  #once(command: string, ms: number, isCancellable: boolean): Promise<string | null> {
    const bytes = encode(command);
    if (bytes === null) return Promise.reject(new Stop('line', command));
    if (isCancellable && this.#signal.aborted) {
      return Promise.reject(new Stop('cancelled', command));
    }
    if (this.#isLost) return Promise.reject(new Stop('lost', command));
    this.#replies.await(command);
    return new Promise((resolve, reject) => {
      let isOver = false;
      const end = (settle: () => void): void => {
        if (isOver) return;
        isOver = true;
        this.#heard = null;
        this.#signal.removeEventListener('abort', cancel);
        settle();
      };
      const cancel = (): void => {
        end(() => {
          reject(new Stop('cancelled', command));
        });
      };
      this.#heard = (reply) => {
        end(() => {
          if (reply === null) reject(new Stop('lost', command));
          else resolve(reply);
        });
      };
      if (isCancellable) this.#signal.addEventListener('abort', cancel);
      this.#port.write(bytes).catch(() => {
        end(() => {
          reject(new Stop('lost', command));
        });
      });
      void this.#clock.wait(ms).then(() => {
        end(() => {
          resolve(null);
        });
      });
    });
  }
}
