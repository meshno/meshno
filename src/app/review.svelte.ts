// A running repeater after it was read: the review, sending, the restart and done, as the page
// shows them (chapter 07, steps 5 to 8; UI-75 to UI-83). Unproven on a radio.
import { existing } from '../text/mesh';
import { COMMAND_BYTES } from '../domain/companion';
import { isUnanswered } from '../domain/console';
import { trimSpaces } from '../domain/settings';
import { linesFor, wishOf, type Known } from '../domain/commands';
import { hasAdvertLoc, isAtLeast, type Release } from '../domain/firmware';
import { partOf } from '../domain/names';
import { afterSave, NO_NAMES, tickedNames, type Removable } from '../domain/plan';
import {
  areDelaysRight,
  review,
  valueOf,
  type Delays,
  type Row,
  type RowId,
} from '../domain/review';
import { delaysFor } from '../domain/settings';
import { asksFirst, radioOf, silenceOf, whyNot } from '../domain/timing';
import { readTable, type Table } from '../domain/table';
import { Lost, Stopped } from './companion';
import { advertise, restart, sendLines, type Back, type Sent, type SendEnd } from './mesh';
import { plan } from './plan.svelte';
import { remote } from './remote.svelte';
import { sortFor } from './send.svelte';
import { tune, type Progress, type TuneEnd } from './tuning';
import { realClock } from './usb';

export type Stage = 'review' | 'tuning' | 'sending' | 'stopped' | 'restarting' | 'notBack';

/** The timing row as the user chose it (TIME-11, TIME-13); null delays are not valid. */
export type TimingChoice = { mode: 'auto' } | { mode: 'hand'; delays: Delays | null };

/** Left alone after tuning, it goes on after this many seconds (TIME-62, TIME-63). */
export type Advert = 'sending' | 'there' | 'notThere' | 'unanswered';

/** `region def` came in 1.16 (REG-33). */
const DEF_FROM: Release = [1, 16, 0];

const seconds = (): number => Math.floor(Date.now() / 1000);

class Reviewing {
  stage = $state<Stage>('review');
  ticks = $state.raw<ReadonlyMap<RowId, boolean>>(new Map());
  edited = $state.raw<ReadonlySet<RowId>>(new Set());
  /** Rows the user read; with those edited, they stay where they are (MESH-92). */
  asked = $state.raw<ReadonlySet<RowId>>(new Set());
  /** Read when the user asked, and what sending set (MESH-62, MESH-115, MESH-116). */
  extra = $state.raw<ReadonlyMap<string, string | null>>(new Map());
  table = $state.raw<Table | null>(null);
  removable = $state.raw<Removable[]>([]);
  staying = $state.raw<string[]>([]);
  removed = $state.raw<ReadonlySet<string>>(NO_NAMES);
  /** Power as the user chose it, once `get tx` was read (MESH-103, MESH-104). */
  power = $state<number | null>(null);
  /** A row being read (MESH-62). */
  reading = $state<RowId | null>(null);
  lines = $state.raw<string[]>([]);
  sent = $state.raw<Sent[]>([]);
  end = $state.raw<SendEnd | null>(null);
  back = $state.raw<Back | null>(null);
  advert = $state<Advert | null>(null);
  /** The names of the regions could not be loaded (REG-16). */
  failed = $state(false);
  /** A line typed in the console is under way (MESH-140). */
  typing = $state(false);
  timing = $state.raw<TimingChoice>({ mode: 'auto' });
  /** Where this run's lines begin in the history: its log and what it says of its pace (MESH-114, UI-81). */
  logFrom = 0;
  /** After `region save`, what the regions read again lack or still hold (REG-29). */
  regionsCheck = $state.raw<{ missing: string[]; left: string[] } | null>(null);
  /** The user's tick for asking the neighbours first, where there is one (TIME-21). */
  asksTicked = $state<boolean | null>(null);
  /** What tuning found, for this run (TIME-60, TIME-66). */
  found = $state.raw<Delays | null>(null);
  tuning = $state.raw<Progress | null>(null);
  tuned = $state.raw<TuneEnd | null>(null);
  /** A run has ended: the review shows what it did, with a check mark (UI-83). */
  outcome = $state(false);
  /** The delays were just found and sent, so the timing row says so and is not ticked (MESH-116). */
  tunedNow = $state(false);
  /** What was ticked when the run began: what still differs after it stays ticked, to try again. */
  #was = new Map<RowId, boolean>();
  /** After tuning: why it was not tuned, or that its delays were right already (TIME-60). */
  tuneNote = $state<{ failed: 'discover' | 'reading' } | { right: true } | null>(null);
  #for: unknown = null;
  #placed: unknown = null;
  /** The repeater the plan was filled from: reading it again keeps the user's edits. */
  #key: string | null = null;
  #stop = new AbortController();
  #stopAsking = new AbortController();

  readonly values = $derived(new Map([...(remote.read?.values ?? []), ...this.extra]));
  readonly release = $derived.by((): Release => {
    const release = remote.read?.version.release;
    return Array.isArray(release) ? (release as Release) : [0, 0, 0];
  });
  readonly isBusy = $derived(
    this.stage === 'tuning' || this.stage === 'sending' || this.stage === 'restarting',
  );

  /** Whether to ask the neighbours first: always, or by its tick (TIME-20, TIME-21). */
  readonly asks = $derived.by(() => {
    const hours = plan.settings?.floodAdvertHours.value ?? 0;
    const first = asksFirst(remote.read?.upSeconds ?? null, hours);
    return first.always ? first : { always: false, ticked: this.asksTicked ?? first.ticked };
  });

  /** After tuning: how many count, and the delays for them (TIME-57, TIME-60). */
  readonly counted = $derived.by(() => {
    const tuned = this.tuned;
    if (tuned?.end !== 'found' && tuned?.end !== 'failed') return null;
    const neighbours = tuned.neighbours ?? [];
    const count = neighbours.filter((one) => whyNot(one) === null).length;
    const table = plan.settings?.timing.value;
    if (!table) return null;
    const [, tx, direct, rx] = delaysFor(table, count);
    const delays: Delays = [tx, direct, rx];
    return { count, delays };
  });

  /** The rows and the lines to send, once the place is known (MESH-75). */
  readonly result = $derived.by(() => {
    const { place, site } = plan;
    const read = remote.read;
    const contact = remote.repeater;
    if (!place || !plan.location || !read || !contact) return null;
    const known: Known = {
      table: this.table,
      removed: this.removed,
      gpsAdvert: this.values.get('gps advert') ?? null,
      hasAdvertLoc: hasAdvertLoc(this.release),
      power: this.power,
      publicKey: contact.key,
      keepsPosition: true,
    };
    const made = linesFor(place, site, this.#choices(), known, {
      bytes: COMMAND_BYTES,
      hasDef: isAtLeast(this.release, DEF_FROM),
    });
    // MESH-87: a position goes only where the user moved the place; the stored one is not read.
    const lines = this.isMoved
      ? made.lines
      : made.lines.filter((line) => !/^(set lat |set lon |set advert\.loc |gps )/.test(line));
    return review({
      lines,
      refused: made.refused,
      values: this.values,
      isTableRead: this.table !== null,
      release: this.release,
      name: contact.name,
      changed: plan.changed,
      edited: this.edited,
      ticks: this.ticks,
      timing:
        this.timing.mode === 'auto'
          ? { mode: 'auto', found: this.found }
          : { mode: 'hand', delays: this.timing.delays },
    });
  });

  /**
   * Started once for each read; the regions asked for again for a place that comes or moves, and
   * sorted again for any change of what is wanted (MESH-70, MESH-76, REG-14).
   */
  follow(): void {
    const read = remote.read;
    if (read && read !== this.#for) this.#start();
    if (!plan.place || !plan.isReady) return;
    if (plan.place !== this.#placed) {
      this.#placed = plan.place;
      this.#wished = this.#wish();
      void this.#placedAt();
    } else if (this.#wish().some((one, i) => one !== this.#wished[i])) {
      this.#wished = this.#wish();
      void this.#sort();
    }
  }

  #wished: unknown[] = [];
  #wish = (): unknown[] => [plan.limits, plan.custom, plan.changed];

  /** The regions of the place and those added by hand, asked for by name (REG-05). */
  #wanted(): string[] {
    return [...plan.regions.map(({ name }) => name), ...plan.custom];
  }

  tick(id: RowId, isTicked: boolean): void {
    this.ticks = new Map([...this.ticks, [id, isTicked]]);
  }

  /** Editing a row ticks it (MESH-92). */
  edit(id: RowId): void {
    this.edited = new Set([...this.edited, id]);
    this.tick(id, true);
  }

  untickRemoval(name: string, isTicked: boolean): void {
    const others = [...this.removed].filter((one) => one !== name);
    this.removed = new Set(isTicked ? [...others, name] : others);
  }

  /** Just this row's values, asked for (MESH-62, MESH-68); every edit stays. */
  async read(id: RowId, commands: string[]): Promise<void> {
    const session = remote.session;
    if (!session || this.reading) return;
    this.reading = id;
    this.asked = new Set([...this.asked, id]);
    this.#stop = new AbortController();
    session.stopBy(this.#stop.signal);
    try {
      for (const command of commands) {
        this.#set(command, await session.ask(command));
      }
      const tx = this.values.get('get tx');
      if (id === 'power' && tx?.startsWith('> ')) this.power ??= Number(valueOf(tx));
      // What it holds is the text to edit, unless the user has typed already (MESH-89).
      const owner = this.values.get('get owner.info');
      if (id === 'ownerInfo' && owner?.startsWith('> ') && !this.edited.has(id)) {
        plan.ownerInfo = valueOf(owner);
      }
    } catch (error) {
      if (!(error instanceof Stopped || error instanceof Lost)) throw error;
    } finally {
      this.reading = null;
    }
  }

  /** Step 6, after tuning where the timing row is automatic and ticked (MESH-110 to MESH-114, TIME-30). */
  async send(): Promise<void> {
    const result = this.result;
    if (!result || this.stage !== 'review' || this.reading || this.typing) return;
    const tunes = result.rows.some(({ tunes: does }) => does);
    if (result.send.length === 0 && !tunes) return;
    this.sent = [];
    if (tunes) this.found = null;
    this.tuneNote = null;
    this.regionsCheck = null;
    this.outcome = false;
    this.#was = new Map(result.rows.map(({ id, ticked }) => [id, ticked]));
    plan.go('send');
    if (tunes) await this.#tune();
    else await this.#sendNow();
  }

  /** TIME-38. */
  stopAsking(): void {
    this.#stopAsking.abort();
  }

  /** All three delays read, and those found (TIME-64). */
  get isTimingRight(): boolean {
    const delays = this.counted?.delays;
    return delays !== undefined && areDelaysRight(delays, this.values);
  }

  /** After a run: why a row still differs, from the answers its lines got (UI-83); else null. */
  failureOf(row: Row): string | null {
    if (!this.outcome || !row.differs) return null;
    const t = existing.failedWhy;
    if (row.id === 'timing' && this.tuneNote && 'failed' in this.tuneNote) {
      return existing.tuning.failed[this.tuneNote.failed];
    }
    for (const { line } of row.items) {
      const got = this.sent.find((one) => one.line === line);
      if (!got) continue;
      if (got.verdict === 'refused') return t.refused(got.reply ?? '');
      if (got.verdict === 'unanswered') return t.silent;
      if (got.verdict !== 'done') return t.odd(got.reply ?? '');
    }
    return t.notSent;
  }

  /** After a silence, a stop or a lost companion, from the first line not answered (MESH-113). */
  async goOn(): Promise<void> {
    const end = this.end;
    if (end && end.end !== 'sent') await this.#run(end.at);
  }

  stop(): void {
    this.#stop.abort();
  }

  /**
   * A line from the console: as typed, without a tag, once, and not waited for where it never
   * answers; it does not change the review (MESH-140, MESH-144, MESH-146).
   */
  async type(line: string): Promise<void> {
    const session = remote.session;
    if (!session || this.isBusy || this.typing) return;
    this.typing = true;
    this.#stop = new AbortController();
    session.stopBy(this.#stop.signal);
    try {
      if (isUnanswered(line)) await session.tell(line);
      else await session.ask(line, { isTyped: true });
    } catch (error) {
      if (!(error instanceof Stopped || error instanceof Lost)) throw error;
    } finally {
      this.typing = false;
    }
  }

  /** MESH-122: the logins once more, without `reboot`. */
  async waitAgain(): Promise<void> {
    await this.#restart(true);
  }

  /** MESH-132. */
  async sendAdvert(): Promise<void> {
    const session = remote.session;
    const companion = remote.companion;
    if (!session || !companion || this.advert === 'sending') return;
    this.advert = 'sending';
    this.#stop = new AbortController();
    session.stopBy(this.#stop.signal);
    const read = this.#for;
    try {
      const found = await advertise(session, companion, {
        clock: realClock,
        name: remote.repeater?.name ?? session.contact.name,
        at: this.#placeSent(),
      });
      // Another repeater meanwhile: this one's advert is not said there.
      if (read === this.#for)
        this.advert = found === null ? 'unanswered' : found ? 'there' : 'notThere';
    } catch (error) {
      if (!(error instanceof Stopped || error instanceof Lost)) throw error;
      if (read === this.#for) this.advert = null;
    }
  }

  /** Back to the review, with nothing of a run kept (UI-82, TIME-39). */
  backToReview(): void {
    this.outcome = false;
    this.tunedNow = false;
    this.tuneNote = null;
    this.found = null;
    this.tuning = null;
    this.tuned = null;
    this.stage = 'review';
    this.end = null;
    this.back = null;
    this.advert = null;
    // Not where the user went meanwhile, as when leaving stopped the run.
    if (plan.step === 'send') plan.go('review');
  }

  #start(): void {
    const read = remote.read;
    const contact = remote.repeater;
    this.#for = read;
    this.#placed = null;
    this.outcome = false;
    this.tunedNow = false;
    this.stage = 'review';
    this.ticks = new Map();
    this.edited = new Set();
    this.asked = new Set();
    this.extra = new Map();
    this.removable = [];
    this.staying = [];
    this.removed = NO_NAMES;
    this.power = null;
    this.lines = [];
    this.sent = [];
    this.end = null;
    this.back = null;
    this.advert = null;
    this.failed = false;
    this.found = null;
    this.tuning = null;
    this.tuned = null;
    this.table = read?.table ?? null;
    if (!read || !contact) return;
    // Read again into the review (MESH-113): the user's edits stay.
    if (contact.key === this.#key) return;
    this.#key = contact.key;
    this.timing = { mode: 'auto' };
    this.asksTicked = null;
    // The place part read back out of its name (CTRY-56, CTRY-57), and its position
    // shared as `gps advert` says (MESH-87, MESH-89).
    const templates = plan.everywhere.map(({ file }) => file.naming.template);
    plan.typed = partOf(contact.name, templates);
    plan.ownerInfo = '';
    // A running repeater's position is shared from the pin, or from its GPS: never as 0, 0 (MESH-87).
    if (plan.changed.sharePosition === undefined || plan.changed.sharePosition === 'no') {
      plan.changed = { ...plan.changed, sharePosition: 'pin' };
    }
  }

  /** The regions of a place that came or moved: asked for by name, and sorted (MESH-70, REG-16). */
  async #placedAt(): Promise<void> {
    const place = plan.place;
    const session = remote.session;
    if (!place) return;
    if (this.table?.mayLack && session && !this.isBusy) {
      this.#stop = new AbortController();
      session.stopBy(this.#stop.signal);
      const table = await readTable((command) => session.ask(command), this.#wanted()).catch(
        (error: unknown) => {
          if (error instanceof Stopped || error instanceof Lost) return null;
          throw error;
        },
      );
      if (table && !('unanswered' in table)) this.table = table;
    }
    await this.#sort();
  }

  async #sort(): Promise<void> {
    const { place } = plan;
    const table = this.table;
    if (!place || !table) return;
    try {
      const sorted = await sortFor(table, place, wishOf(place, plan.site, this.#choices()));
      if (plan.place !== place) return;
      this.removable = sorted.removable;
      this.staying = sorted.staying;
      this.removed = tickedNames(sorted.removable);
    } catch {
      this.failed = true;
    }
  }

  #choices() {
    return {
      changed: plan.changed,
      limits: plan.limits,
      part: plan.part,
      ownerInfo: plan.ownerInfo,
      adminPassword: plan.adminPassword,
      custom: plan.custom,
    };
  }

  /** TIME-30 to TIME-41; Stop goes back to the review as it was (TIME-39). */
  async #tune(): Promise<void> {
    const session = remote.session;
    if (!session) return;
    // Its log starts fresh, with its own lines (UI-81).
    this.logFrom = remote.log.length;
    this.stage = 'tuning';
    this.tuned = null;
    this.tuning = { round: 0, silenceLeft: null, found: 0, done: 0 };
    this.#stop = new AbortController();
    this.#stopAsking = new AbortController();
    session.stopBy(this.#stop.signal);
    const radio = radioOf(this.values.get('get radio') ?? '');
    const asks = this.asks;
    const end = await tune(session, {
      asks: asks.always || asks.ticked,
      // Without the radio read, the longest silence (TIME-35).
      silence: radio ? silenceOf(radio) : 60,
      clock: realClock,
      signal: this.#stop.signal,
      stopAsking: this.#stopAsking.signal,
      progress: (progress) => {
        this.tuning = progress;
      },
    });
    if (end.end === 'stopped' || end.end === 'lost') {
      this.backToReview();
      return;
    }
    // TIME-60: what it found goes straight into the run; a failure leaves the timing out.
    this.tuned = end;
    if (end.end === 'found') {
      this.found = this.counted?.delays ?? null;
      this.tuneNote = this.isTimingRight ? { right: true } : null;
    } else {
      this.found = null;
      this.tuneNote = { failed: end.why };
    }
    await this.#sendNow();
  }

  async #sendNow(): Promise<void> {
    // Its log is its own lines, not the reading's or tuning's; a run taken up again keeps its own.
    if (this.sent.length === 0) this.logFrom = remote.log.length;
    const lines = this.result?.send ?? [];
    if (lines.length === 0) {
      // After tuning that left nothing to send, it says so; else back to the review.
      if (this.tuneNote) this.#finish();
      else this.backToReview();
      return;
    }
    this.lines = lines;
    await this.#run(0);
  }

  async #run(from: number): Promise<void> {
    const session = remote.session;
    const companion = remote.companion;
    if (!session || !companion) return;
    this.stage = 'sending';
    this.end = null;
    this.#stop = new AbortController();
    session.stopBy(this.#stop.signal);
    // Answered lines from before stay; what is sent again replaces them.
    this.sent = this.sent.slice(0, from);
    const end = await sendLines(session, companion, this.lines, {
      from,
      seconds,
      sent: (at, sent) => {
        this.sent = [...this.sent.slice(0, at), sent];
        if (sent.verdict === 'done') this.#took(sent.line);
      },
      reread: (table) => {
        // REG-29: what it holds now against the plan; a region that no longer fits is offered.
        this.table = table;
        this.regionsCheck = table ? afterSave(table, this.#wanted(), this.removed) : null;
        void this.#sort();
      },
      wanted: this.#wanted(),
    });
    this.end = end;
    if (end.end !== 'sent') this.stage = 'stopped';
    else if (end.restarts) await this.#restart(false);
    else this.#finish();
  }

  /**
   * The review again, with what the repeater has now in its rows (MESH-116); what failed still
   * differs and stays ticked, to try again (UI-83).
   */
  #finish(): void {
    this.stage = 'review';
    this.ticks = new Map(this.#was);
    this.tunedNow = this.found !== null && !(this.tuneNote && 'failed' in this.tuneNote);
    this.outcome = true;
    plan.go('review');
  }

  async #restart(isAgain: boolean): Promise<void> {
    const session = remote.session;
    const companion = remote.companion;
    if (!session || !companion) return;
    this.stage = 'restarting';
    this.#stop = new AbortController();
    session.stopBy(this.#stop.signal);
    const isNew = this.sent.some(
      ({ line, verdict }) => line.startsWith('password ') && verdict === 'done',
    );
    try {
      this.back = await restart(
        session,
        companion,
        [...(isNew ? [trimSpaces(plan.adminPassword)] : []), remote.password],
        { clock: realClock, signal: this.#stop.signal, seconds, isAgain },
      );
    } catch (error) {
      if (!(error instanceof Stopped || error instanceof Lost)) throw error;
      this.back = { back: false };
    }
    if (this.back.back) {
      this.#set('get radio', this.back.radio);
      this.#newPassword(this.back.password);
    }
    if (this.back.back) this.#finish();
    else this.stage = 'notBack';
  }

  /** What was sent and answered is what it has from then on (MESH-116, MESH-131). */
  #took(line: string): void {
    const set = /^set (\S+) (.*)$/.exec(line);
    if (set) {
      const [, name = '', value = ''] = set;
      if (name === 'name') remote.rename(value);
      else if (name === 'advert.loc') this.#set('gps advert', `> ${value}`);
      else this.#set(`get ${name}`, `> ${value}`);
    } else if (line.startsWith('password ')) this.#newPassword(trimSpaces(line.slice(9)));
    else if (line.startsWith('powersaving ')) this.#set('powersaving', line.slice(12));
    else if (line.startsWith('gps advert ')) this.#set('gps advert', `> ${line.slice(11)}`);
  }

  /** Logins from then on use it, and a remembered one is replaced (MESH-31, MESH-121). */
  #newPassword(password: string): void {
    remote.session?.usePassword(password);
    remote.usePassword(password);
  }

  #set(command: string, reply: string | null): void {
    this.extra = new Map([...this.extra, [command, reply]]);
  }

  /** The position this run set, as its advert carries it (MESH-87, MESH-132). */
  #placeSent(): { lat: number; lon: number } | null {
    const done = (start: string): number =>
      Number(
        this.sent
          .find(({ line, verdict }) => line.startsWith(start) && verdict === 'done')
          ?.line.slice(start.length) ?? NaN,
      );
    const [lat, lon] = [done('set lat '), done('set lon ')];
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  }

  /** The user put the place somewhere other than where its advert says (MESH-76, MESH-87). */
  get isMoved(): boolean {
    const [place, was] = [plan.place, remote.read?.standing.place ?? null];
    return !!place && (!was || place.lat !== was.lat || place.lon !== was.lon);
  }
}

export const reviewing = new Reviewing();

/** Nothing leaves a run without the user confirming it (MESH-114). */
plan.guards.add(() => {
  // A lost companion ends the run by itself (MESH-13).
  if (!reviewing.isBusy || !remote.isConnected) return true;
  if (!confirm(existing.leaveRun)) return false;
  reviewing.stop();
  return true;
});
