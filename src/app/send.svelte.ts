// A run to a new repeater on USB, as the page shows it (chapter 06, UI-53).
import { sendTexts } from '../text/send';
import { hasAdvertLoc } from '../domain/firmware';
import { firstPower, powerQuestion, type PowerQuestion } from '../domain/boards';
import { blockFor, wishOf, type Choices, type Refusal as BlockRefusal } from '../domain/commands';
import type { Place } from '../domain/geo';
import {
  NO_NAMES,
  planRegions,
  sortRegions,
  tickedNames,
  widerLimits,
  widerNames,
  type Removable,
  type Wish,
} from '../domain/plan';
import { knownRegions, regionsAt, type Site } from '../domain/regions';
import type { Table } from '../domain/table';
import { openPort, type Open } from './serial';
import { realClock, run, type Clock, type Entry, type Outcome, type Port, type Read } from './usb';
import { loader, plan } from './plan.svelte';

/** `stopping`: power saving is put back before the port closes (USB-25). */
export type Phase =
  'idle' | 'connecting' | 'reading' | 'questions' | 'sending' | 'stopping' | 'end';

/** Step 5's list (USB-51). */
export interface Questions {
  power: PowerQuestion;
  /** The country's limit of radiated power, dBm. */
  limit: number | null;
  removable: Removable[];
  staying: string[];
}

export interface Answer {
  /** Null keeps what the board has (USB-47). */
  power: number | null;
  removed: ReadonlySet<string>;
}

/** Why the page stopped before step 6. */
export type Decided =
  | { why: 'user' }
  | { why: 'tooMany'; names: string[] }
  | { why: 'block'; refused: BlockRefusal[] }
  | { why: 'load' };

/** What the run is for. */
export interface Job {
  place: Place;
  site: Site;
  choices: Choices;
  /** The setting's power (SET-12). */
  setting: number;
  limit: number | null;
}

const DOTS = '••••••';

/**
 * A line as shown and logged: passwords and a private key are dots, but a guest password a country
 * publishes (USB-39, MESH-145).
 */
export function shownCommand(command: string, showsGuest: boolean): string {
  if (command.startsWith('password ')) return `password ${DOTS}`;
  if (command.startsWith('set prv.key ')) return `set prv.key ${DOTS}`;
  if (!showsGuest && command.startsWith('set guest.password ')) {
    return `set guest.password ${DOTS}`;
  }
  return command;
}

/** The repeater echoes the admin password in its reply, and gives the guest one when asked (USB-39, MESH-145). */
export function shownReply(command: string, reply: string | null): string | null {
  if (reply === null) return reply;
  if (command.startsWith('password ')) return `password now: ${DOTS}`;
  if (command.startsWith('get guest.password') || command.startsWith('get prv.key'))
    return `> ${DOTS}`;
  return reply;
}

/** The log as copied (USB-42). */
export function logText(log: Entry[], showsGuest: boolean): string {
  return log
    .map(({ command, state, reply }) => {
      const said = shownReply(command, reply);
      return `${shownCommand(command, showsGuest)}\n  ${state}${said === null ? '' : `: ${said}`}`;
    })
    .join('\n');
}

/**
 * The regions to offer for removal: names of every country are loaded only when needed (REG-16),
 * over USB and the mesh.
 */
export async function sortFor(
  table: Table,
  place: Place,
  wish: Wish | null,
): Promise<Pick<Questions, 'removable' | 'staying'>> {
  if (!wish) return { removable: [], staying: [] };
  const kept = [...wish.wanted.map(({ name }) => name), ...wish.custom];
  if (table.regions.every(({ name }) => kept.includes(name))) return { removable: [], staying: [] };
  const everywhere = await loader.siteOf(loader.index.map(({ id }) => id));
  const wider = widerLimits(everywhere);
  const near = await loader.siteFor(place, wider);
  const names = widerNames(regionsAt(place, near, wider) ?? []);
  return sortRegions(table, wish, knownRegions(everywhere), names);
}

/** The job of the plan as it is; the password is left out where none is to be set (USB-02). */
export function jobFor(): Job | null {
  const { place, settings, location } = plan;
  if (!place || !settings || !location) return null;
  return {
    place,
    site: plan.site,
    choices: {
      changed: plan.changed,
      limits: plan.limits,
      part: plan.part,
      ownerInfo: plan.ownerInfo,
      adminPassword: plan.noPassword ? '' : plan.adminPassword,
      custom: plan.custom,
    },
    setting: settings.txPower.value,
    limit: location.country.file.radio.maxErpDbm,
  };
}

export class Sending {
  phase = $state<Phase>('idle');
  /** The port was not chosen, or did not open (USB-04). */
  portProblem = $state<'none' | 'failed' | null>(null);
  /** It has not answered `ver` for 6 s, since then (USB-15). */
  waitingSince = $state<number | null>(null);
  log = $state.raw<Entry[]>([]);
  read = $state.raw<Read | null>(null);
  questions = $state.raw<Questions | null>(null);
  /** The lines of step 6 and 7, once made. */
  lines = $state.raw<string[]>([]);
  /** The regions wanted and those ticked for removal, as sent (REG-29). */
  wanted = $state.raw<string[]>([]);
  removed = $state.raw<ReadonlySet<string>>(NO_NAMES);
  outcome = $state.raw<Outcome | null>(null);
  decided = $state.raw<Decided | null>(null);
  readonly isBusy = $derived(this.phase !== 'idle' && this.phase !== 'end');
  /** Where step 6 began in the log, at `time`; -1 is not yet (USB-31). */
  readonly sentFrom = $derived(this.log.findIndex(({ command }) => command.startsWith('time ')));
  #controller = new AbortController();
  #answer: ((answer: Answer | null) => void) | null = null;
  /** The run that may change what is shown; one closed or replaced changes nothing more. */
  #runs = 0;
  /** The last run's port, until it is closed: the next waits for it (USB-37). */
  #closing: Promise<void> = Promise.resolve();

  /** Steps 1 to 7, the port closed at the end however it ended (USB-37). */
  async start(job: Job, open: () => Promise<Open | 'none' | 'failed'> = openPort): Promise<void> {
    this.#reset();
    const mine = this.#runs;
    this.phase = 'connecting';
    await this.#closing;
    const opened = await open();
    if (typeof opened === 'string') {
      if (mine !== this.#runs) return;
      this.portProblem = opened;
      this.phase = 'idle';
      return;
    }
    const ran = mine === this.#runs ? this.runOn(job, opened.port, realClock) : null;
    this.#closing = (async () => {
      try {
        await ran;
      } finally {
        await opened.close();
      }
    })();
    try {
      await this.#closing;
    } finally {
      if (mine === this.#runs) this.phase = 'end';
    }
  }

  /** Steps 2 to 7 on a port that is open. */
  async runOn(job: Job, port: Port, clock: Clock): Promise<Outcome> {
    const mine = this.#runs;
    const isMine = (): boolean => mine === this.#runs;
    const wish = wishOf(job.place, job.site, job.choices);
    this.wanted = wish ? [...wish.wanted.map(({ name }) => name), ...wish.custom] : [];
    const outcome = await run({
      port,
      clock,
      wanted: this.wanted,
      decide: (read) => (isMine() ? this.#decide(read, job, wish, isMine) : Promise.resolve(null)),
      report: (log) => {
        if (!isMine()) return;
        this.log = log;
        if (this.phase === 'connecting') this.phase = 'reading';
        if (log.length > 0) this.waitingSince = null;
      },
      signal: this.#controller.signal,
      seconds: () => Math.floor(Date.now() / 1000),
      waiting: () => {
        if (isMine()) this.waitingSince = clock.now();
      },
    });
    if (isMine()) {
      this.log = outcome.log;
      this.outcome = outcome;
    }
    return outcome;
  }

  /** The user's choices at step 5, or null to stop (USB-30). */
  answer(answer: Answer | null): void {
    if (this.phase === 'questions') this.phase = answer ? 'sending' : 'stopping';
    this.#answer?.(answer);
    this.#answer = null;
  }

  /** Stop and cancel do not ask (UI-54). */
  stop(): void {
    this.#controller.abort();
    this.answer(null);
  }

  /** Back to before connecting; a run still going stops, and shows nothing more. */
  close(): void {
    this.stop();
    this.#reset();
  }

  #reset(): void {
    this.#runs++;
    this.#answer = null;
    this.#controller = new AbortController();
    this.phase = 'idle';
    this.portProblem = null;
    this.waitingSince = null;
    this.log = [];
    this.read = null;
    this.questions = null;
    this.lines = [];
    this.wanted = [];
    this.removed = NO_NAMES;
    this.outcome = null;
    this.decided = null;
  }

  async #decide(
    read: Read,
    job: Job,
    wish: Wish | null,
    isMine: () => boolean,
  ): Promise<string[] | null> {
    const signal = this.#controller.signal;
    this.read = read;
    let sorted: Pick<Questions, 'removable' | 'staying'>;
    try {
      sorted = await sortFor(read.table, job.place, wish);
    } catch {
      this.decided = { why: 'load' };
      return null;
    }
    // Stopped while the countries came (UI-54).
    if (signal.aborted || !isMine()) return null;
    const power = powerQuestion(read.board, read.tx, job.setting, job.limit);
    this.questions = { power, limit: job.limit, ...sorted };
    let answer: Answer = { power: firstPower(power), removed: tickedNames(sorted.removable) };
    // USB-49, USB-51: asked together, and only where there is something to ask.
    if (power.ask !== 'none' || sorted.removable.length > 0) {
      this.phase = 'questions';
      const given = await new Promise<Answer | null>((resolve) => {
        this.#answer = resolve;
      });
      if (given === null || !isMine()) {
        if (isMine()) this.decided = { why: 'user' };
        return null;
      }
      answer = given;
    }
    const regions = wish && planRegions(read.table, wish, answer.removed);
    if (regions && 'tooMany' in regions) {
      this.decided = { why: 'tooMany', names: regions.tooMany };
      this.phase = 'stopping';
      return null;
    }
    const block = blockFor(job.place, job.site, job.choices, {
      table: read.table,
      removed: answer.removed,
      gpsAdvert: read.gpsAdvert,
      hasAdvertLoc: hasAdvertLoc(read.version.release),
      power: answer.power,
      publicKey: read.publicKey,
    });
    if ('refused' in block) {
      this.decided = { why: 'block', refused: block.refused };
      this.phase = 'stopping';
      return null;
    }
    this.lines = block.lines;
    this.removed = answer.removed;
    this.phase = 'sending';
    return block.lines;
  }
}

export const sending = new Sending();

plan.guards.add(() => {
  if (sending.isBusy && !confirm(sendTexts.leave)) return false;
  sending.close();
  return true;
});
