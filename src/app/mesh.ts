// A running repeater over the mesh, steps 3 and 4 of chapter 07: the login and the read, through a
// companion that is connected. Unproven on a radio: tested on one simulated from the source.
import type { Contact, Health } from '../domain/companion';
import { isAtLeast, readVersion, type Release, type Version } from '../domain/firmware';
import { standingOf, type Standing } from '../domain/standing';
import { readTable, type Table } from '../domain/table';
import { judge, type Verdict } from '../domain/replies';
import { Lost, Stopped, type Companion, type Login, type Reply } from './companion';
import type { Clock } from './usb';

/** The oldest release updated (MESH-01). */
const OLDEST: Release = [1, 15, 0];
/** Where `flood.max.unscoped` came (MESH-03). */
const UNSCOPED_FROM: Release = [1, 16, 0];
/** Times MESH-54 may happen between a login, a read and an asking again (MESH-55). */
const RECOVERIES = 3;

export interface Entry {
  command: string;
  /** `sent` is not waited for. */
  state: 'waiting' | 'answered' | 'unanswered' | 'sent';
  reply: string | null;
  /** How well the companion heard the reply, dB (MESH-141). */
  snr: number | null;
  /** When it was sent, ms. */
  at: number;
  /** How long its answer took, ms: the round trip (MESH-69). */
  took?: number;
  /** A reading of the neighbours, in one line (TIME-56). */
  reading?: Reading;
  /** Answered to a sending that went as a flood (MAP-90). */
  isFlood?: boolean;
}

/** The page asked for, from 1, how often, and how many it holds, or that it failed (TIME-56). */
export interface Reading {
  page: number;
  sendings: number;
  held: number | null;
  failed: boolean;
}

export interface Options {
  companion: Companion;
  clock: Clock;
  signal: AbortSignal;
  /** The history, each time it changes (MESH-69, MESH-141). */
  report: (log: Entry[]) => void;
  /** The contact, each time its path changes, so that what is drawn follows (MAP-52, MAP-90). */
  moved?: (contact: Contact) => void;
}

/** MESH-30 to MESH-37, with MESH-36's path found. */
export type LoggedIn = { as: 'admin'; contact: Contact } | { as: Exclude<Login, 'admin'> };

/** A login: by its path, else, or if asked to, by flood (MESH-33, MESH-34, MESH-36). */
export async function logIn(
  companion: Companion,
  contact: Contact,
  password: string,
  { isFlood: asksFlood, signal }: { isFlood: boolean; signal: AbortSignal },
): Promise<LoggedIn> {
  const { key } = contact;
  if (asksFlood && contact.path !== 'unknown') await companion.forgetPath(key);
  let { as, isFlood } = await companion.login(key, password, signal);
  if (as === 'none' && !isFlood) {
    await companion.forgetPath(key);
    ({ as, isFlood } = await companion.login(key, password, signal));
  }
  if (as !== 'admin') return { as };
  if (!isFlood) return { as, contact };
  const found = (await companion.contacts())?.find((one) => one.key === key);
  return { as, contact: found ?? { ...contact, path: 'unknown' } };
}

/** The repeater logged in to as admin, and the history of what was sent to it. */
export class Session {
  readonly log: Entry[] = [];
  #contact: Contact;
  #options: Options;
  #password: string;
  #recoveries = 0;

  constructor(contact: Contact, password: string, options: Options) {
    this.#contact = contact;
    this.#password = password;
    this.#options = options;
  }

  get contact(): Contact {
    return this.#contact;
  }

  /** Told to the page when its path is not the one before (MAP-52, MAP-90). */
  set contact(contact: Contact) {
    const isMoved = JSON.stringify(contact.path) !== JSON.stringify(this.#contact.path);
    this.#contact = contact;
    if (isMoved) this.#options.moved?.(contact);
  }

  /** What stops it from now on: each run has its own Stop (MESH-56, MESH-114). */
  stopBy(signal: AbortSignal): void {
    this.#options = { ...this.#options, signal };
  }

  /** At a login, a read and an asking again (MESH-55). */
  resetRecoveries(): void {
    this.#recoveries = 0;
  }

  /**
   * A command and its reply, or null. Unanswered along a known path, the path is forgotten, a login
   * floods, and as admin it is asked again from the start (MESH-54, MESH-55).
   */
  async ask(
    command: string,
    options: { isOnce?: boolean; isTyped?: boolean } = {},
  ): Promise<string | null> {
    return (await this.askFor(command, options))?.text ?? null;
  }

  /** As `ask`, with how well it was heard, and whether it was sent more than once (MESH-57). */
  async askFor(command: string, { isOnce = false, isTyped = false } = {}): Promise<Reply | null> {
    const { companion, clock, signal } = this.#options;
    let wasRecovered = false;
    for (;;) {
      const entry: Entry = { command, state: 'waiting', reply: null, snr: null, at: clock.now() };
      this.log.push(entry);
      this.#tell();
      let reply: Awaited<ReturnType<Companion['command']>>;
      try {
        reply = await companion.command(this.contact.key, command, signal, { isOnce, isTyped });
      } catch (error) {
        entry.state = 'unanswered';
        this.#tell();
        throw error;
      }
      entry.state = reply ? 'answered' : 'unanswered';
      entry.reply = reply?.text ?? null;
      entry.snr = reply?.snr ?? null;
      if (reply) entry.took = clock.now() - entry.at;
      if (reply?.isFlood) entry.isFlood = true;
      this.#tell();
      if (reply) return wasRecovered ? { ...reply, sendings: reply.sendings + 1 } : reply;
      if (isOnce || isTyped || !(await this.#recover())) return null;
      wasRecovered = true;
    }
  }

  /**
   * A page of the neighbours, its bytes and after how many sendings it came; the first of a reading
   * is recovered as a command is (TIME-50 to TIME-53).
   */
  async neighbours(
    offset: number,
    canRecover: boolean,
  ): Promise<{ data: Uint8Array; sendings: number } | null> {
    const { companion, signal } = this.#options;
    for (;;) {
      const page = await companion.neighbours(this.contact.key, offset, signal);
      if (page || !canRecover || !(await this.#recover())) return page;
    }
  }

  /** An entry of the history, told now and each time `changed` is called. */
  note(entry: Entry): () => void {
    this.log.push(entry);
    this.#tell();
    return () => {
      this.#tell();
    };
  }

  /**
   * Unanswered along a known path: the path is forgotten, a login floods, and as admin it is asked
   * again (MESH-54, MESH-55). False: not recovered.
   */
  async #recover(): Promise<boolean> {
    const { companion, signal } = this.#options;
    if (this.contact.path === 'unknown' || this.#recoveries >= RECOVERIES) return false;
    this.#recoveries++;
    const login = await logIn(companion, this.contact, this.#password, { isFlood: true, signal });
    // The path was forgotten for the flood, so the next unanswered command is not recovered.
    if (login.as !== 'admin') {
      this.contact = { ...this.contact, path: 'unknown' };
      return false;
    }
    this.contact = login.contact;
    return true;
  }

  /** Sent once, and not waited for: `reboot` (MESH-120, MESH-144). False: the companion did not send it. */
  async tell(command: string): Promise<boolean> {
    const { companion, clock, signal } = this.#options;
    const entry: Entry = { command, state: 'waiting', reply: null, snr: null, at: clock.now() };
    this.log.push(entry);
    this.#tell();
    let isSent = false;
    try {
      isSent = await companion.send(this.contact.key, command, signal);
    } finally {
      entry.state = isSent ? 'sent' : 'unanswered';
      this.#tell();
    }
    return isSent;
  }

  /** A new admin password, set and answered, for the logins from then on (MESH-121). */
  usePassword(password: string): void {
    this.#password = password;
  }

  status(): ReturnType<Companion['status']> {
    return this.#options.companion.status(this.contact.key, this.#options.signal);
  }

  #tell(): void {
    this.#options.report(this.log.map((entry) => ({ ...entry })));
  }
}

/** What was read; a value that is null is unknown (MESH-63). */
export interface Read {
  version: Version;
  /** Each command read, and its reply. */
  values: Map<string, string | null>;
  /** Null: not read, and no region line is sent (REG-07). */
  table: Table | null;
  standing: Standing;
  upSeconds: number | null;
  /** How it fares, from the same status (MESH-154). */
  health: Health | null;
}

/** `again` asks once more; `leave` leaves it unknown, or for `ver` gives up (MESH-66). */
export type Answer = 'again' | 'leave';

export type ReadEnd =
  | { end: 'read'; read: Read }
  /** Older than 1.15.0, or not known: nothing was changed (MESH-01). */
  | { end: 'refused'; found: string }
  /** Two commands in a row unanswered, or `ver` given up (MESH-66, MESH-67). */
  | { end: 'silent'; command: string }
  | { end: 'stopped' }
  | { end: 'lost' };

class Silent extends Error {
  constructor(readonly command: string) {
    super(command);
  }
}

/**
 * Step 4: the values of MESH-61 in its order, each asked again as MESH-66 says. `wanted` are the
 * regions of the place and those added by hand (MESH-70, REG-05).
 */
export async function readRepeater(
  session: Session,
  wanted: string[],
  question: (command: string) => Promise<Answer>,
): Promise<ReadEnd> {
  session.resetRecoveries();
  const values = new Map<string, string | null>();
  /** Commands unanswered in a row (MESH-67). */
  let silent = 0;
  const read = async (command: string): Promise<string | null> => {
    for (;;) {
      const reply = await session.ask(command);
      if (reply !== null) {
        silent = 0;
        values.set(command, reply);
        return reply;
      }
      if (++silent >= 2) throw new Silent(command);
      if ((await question(command)) === 'leave') {
        if (command === 'ver') throw new Silent(command);
        values.set(command, null);
        return null;
      }
      session.resetRecoveries();
    }
  };
  try {
    const shown = await read('ver');
    const version = readVersion(shown ?? '');
    const { release } = version ?? { release: 'unknown' };
    if (!version || release === 'unknown' || release === 'old' || !isAtLeast(release, OLDEST)) {
      return { end: 'refused', found: version?.shown ?? shown?.trim() ?? '' };
    }
    for (const command of [
      'get radio',
      'get path.hash.mode',
      'get advert.interval',
      'get flood.advert.interval',
    ]) {
      await read(command);
    }
    if (isAtLeast(release, UNSCOPED_FROM)) await read('get flood.max.unscoped');
    const table = await readTable(read, wanted);
    const status = await session.status();
    return {
      end: 'read',
      read: {
        version,
        values,
        table: 'unanswered' in table ? null : table,
        standing: standingOf(session.contact.at),
        upSeconds: status?.upSeconds ?? null,
        health: status?.health ?? null,
      },
    };
  } catch (error) {
    if (error instanceof Silent) return { end: 'silent', command: error.command };
    if (error instanceof Stopped) return { end: 'stopped' };
    if (error instanceof Lost) return { end: 'lost' };
    throw error;
  }
}

/** A line sent, and what its reply means (MESH-111, chapter 06). */
export interface Sent {
  line: string;
  reply: string | null;
  verdict: Verdict | 'unanswered';
}

/** How the run ended; `at` is the first line not answered (MESH-113). */
export type SendEnd =
  | { end: 'sent'; restarts: boolean }
  | { end: 'refused' | 'silent' | 'stopped' | 'lost'; at: number };

export interface Sending {
  /** The first line to send: 0, or where a stopped run goes on (MESH-113). */
  from: number;
  /** The computer's clock, s, for the companion's before `clock sync` (TIME-42). */
  seconds: () => number;
  /** Each line as it is answered (MESH-114). */
  sent: (at: number, sent: Sent) => void;
  /** The regions, read again after `region save` (MESH-115, REG-29); null where unanswered. */
  reread: (table: Table | null) => void;
  /** The regions to ask for by name (REG-05). */
  wanted: string[];
}

/**
 * Step 6: `clock sync`, then the lines, each alone; a refusal or a silence stops it, except a
 * silent `clock sync`; `reboot` goes last and is not waited for (MESH-110 to MESH-115, MESH-120).
 */
export async function sendLines(
  session: Session,
  companion: Companion,
  lines: readonly string[],
  { from, seconds, sent, reread, wanted }: Sending,
): Promise<SendEnd> {
  session.resetRecoveries();
  const all = ['clock sync', ...lines];
  let at = from;
  try {
    for (; at < all.length; at++) {
      const line = all[at] ?? '';
      if (line === 'reboot') {
        // Not sent by the companion, it stops here: `reboot` is never sent twice (MESH-111, MESH-122).
        if (!(await session.tell(line))) {
          sent(at, { line, reply: null, verdict: 'unanswered' });
          return { end: 'silent', at };
        }
        sent(at, { line, reply: null, verdict: 'done' });
        return { end: 'sent', restarts: true };
      }
      if (line === 'clock sync') await companion.setClock(seconds());
      const reply = await session.askFor(line);
      const verdict = reply ? judge(line, reply.text, reply.sendings > 1) : 'unanswered';
      sent(at, { line, reply: reply?.text ?? null, verdict });
      if (verdict === 'refused') return { end: 'refused', at };
      if (verdict === 'unanswered' && line !== 'clock sync') return { end: 'silent', at };
      if (line === 'region save' && verdict === 'done') {
        const table = await readTable((command) => session.ask(command), wanted);
        reread('unanswered' in table ? null : table);
      }
    }
    return { end: 'sent', restarts: false };
  } catch (error) {
    if (error instanceof Stopped) return { end: 'stopped', at };
    if (error instanceof Lost) return { end: 'lost', at };
    throw error;
  }
}

/** The first wait after `reboot`, and between logins, ms; and how many logins (MESH-121). */
const BACK_MS = 20_000;
const BETWEEN_MS = 10_000;
const LOGINS = 6;

export type Back =
  | { back: false }
  /** `clock sync`'s reply, null unanswered, and `get radio`'s (MESH-123, MESH-124). */
  | { back: true; password: string; clock: Sent; radio: string | null };

/**
 * Step 7: after 20 s, logins as admin, 10 s apart, six in all, with a blank password, one just set
 * and the one before, in turn. Back, the clocks are set and the radio read (MESH-121 to MESH-124).
 * Waiting again (MESH-122) starts at the logins.
 */
export async function restart(
  session: Session,
  companion: Companion,
  passwords: string[],
  {
    clock,
    signal,
    seconds,
    isAgain,
  }: { clock: Clock; signal: AbortSignal; seconds: () => number; isAgain: boolean },
): Promise<Back> {
  const tried = [...new Set(['', ...passwords])];
  if (!isAgain) await waitUnless(clock, BACK_MS, signal);
  for (let i = 0; i < LOGINS; i++) {
    if (signal.aborted) throw new Stopped();
    if (i > 0) await waitUnless(clock, BETWEEN_MS, signal);
    const password = tried[i % tried.length] ?? '';
    const { as } = await companion.login(session.contact.key, password, signal);
    if (as !== 'admin') continue;
    session.resetRecoveries();
    await companion.setClock(seconds());
    const reply = await session.ask('clock sync');
    const verdict = reply === null ? 'unanswered' : judge('clock sync', reply);
    return {
      back: true,
      password,
      clock: { line: 'clock sync', reply, verdict },
      radio: await session.ask('get radio'),
    };
  }
  return { back: false };
}

/** A wait that Stop ends at once (MESH-56). */
export async function waitUnless(clock: Clock, ms: number, signal: AbortSignal): Promise<void> {
  stopIf(signal);
  const done = new AbortController();
  try {
    await new Promise<void>((resolve) => {
      signal.addEventListener(
        'abort',
        () => {
          resolve();
        },
        { once: true, signal: done.signal },
      );
      void clock.wait(ms).then(resolve);
    });
  } finally {
    // The listener goes with the wait.
    done.abort();
  }
  stopIf(signal);
}

export function stopIf(signal: AbortSignal): void {
  if (signal.aborted) throw new Stopped();
}

/** How long the contacts are looked at after an advert (MESH-132). */
const ADVERT_MS = 20_000;
const LOOK_MS = 2000;

/**
 * Step 8: an advert, sent once as a flood, then the contacts until the repeater is there with its
 * name and position (MESH-52, MESH-132). Null: the advert was not answered.
 */
export async function advertise(
  session: Session,
  companion: Companion,
  { clock, name, at }: { clock: Clock; name: string; at: { lat: number; lon: number } | null },
): Promise<boolean | null> {
  if ((await session.ask('advert', { isOnce: true })) === null) return null;
  const until = clock.now() + ADVERT_MS;
  const isThere = (contact: Contact): boolean =>
    contact.key === session.contact.key &&
    contact.name === name &&
    (at === null ||
      (contact.at !== null &&
        Math.abs(contact.at.lat - at.lat) < 1e-4 &&
        Math.abs(contact.at.lon - at.lon) < 1e-4));
  while (clock.now() < until) {
    if ((await companion.contacts())?.some(isThere)) return true;
    await clock.wait(LOOK_MS);
  }
  return false;
}
