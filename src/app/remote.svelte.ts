// An existing repeater over the mesh, as the page shows it: steps 1 to 4 of chapter 07 (UI-70 to
// UI-76). Unproven on a radio.
import {
  REPEATER,
  batteryOf,
  hopNames,
  passedOnBy,
  type Contact,
  type Hex,
} from '../domain/companion';
import { isAtLeast, readVersion, type Release } from '../domain/firmware';
import { Companion, Lost, Stopped, type Air, type Message } from './companion';
import { openLink, type Open, type Transport } from './links';
import { logIn, readRepeater, Session, type Answer, type Entry, type Read } from './mesh';
import { plan, STEPS, texts, type Step } from './plan.svelte';
import { realClock } from './usb';

/** Connecting that does not finish in this fails (MESH-11). */
const CONNECT_MS = 20_000;
/** How often the battery is read (MESH-16). */
const BATTERY_MS = 60_000;
/** Of what happened on the air, as many as are kept. */
const AIR_KEPT = 40;
/** Left alone this long, a question leaves the value unknown (MESH-66). */
const QUESTION_S = 10;
/** The oldest companion not warned against (MESH-05). */
const OLDEST_COMPANION: Release = [1, 15, 0];

export type Phase = 'idle' | 'connecting' | 'connected' | 'loggingIn' | 'reading' | 'read';

/** What went wrong, said where it happened (MESH-11, MESH-13, MESH-32, MESH-37, MESH-01, MESH-67). */
export type Problem =
  | { at: 'connect'; why: 'none' | 'failed' | 'slow' }
  | { at: 'login'; why: 'guest' | 'unanswered' }
  | { at: 'read'; why: 'refused'; found: string }
  | { at: 'read'; why: 'silent'; command: string }
  | { at: 'link'; why: 'lost' }
  | { at: 'contacts'; why: 'unanswered' };

export interface Question {
  command: string;
  /** Seconds until it is left unknown; null for `ver`, which is not left by itself. */
  left: number | null;
}

const storageKey = (key: Hex): string => `password:${key}`;

function stored(key: Hex): string | null {
  try {
    return localStorage.getItem(storageKey(key));
  } catch {
    return null;
  }
}

class Remote {
  phase = $state<Phase>('idle');
  problem = $state.raw<Problem | null>(null);
  /** The companion's name and version (MESH-05). */
  name = $state<string | null>(null);
  version = $state<string | null>(null);
  millivolts = $state<number | null>(null);
  contacts = $state.raw<Contact[]>([]);
  /** When they were read, by the computer's clock, which set the companion's: s (MESH-12, MESH-21). */
  contactsAt = $state(0);
  filter = $state('');
  chosen = $state<Hex | null>(null);
  password = $state('');
  /** Remember the password for this repeater, in this browser (MESH-31). */
  remember = $state(false);
  /** Forget the path and flood the login (MESH-34). */
  flood = $state(false);
  messages = $state.raw<Message[]>([]);
  log = $state.raw<Entry[]>([]);
  question = $state.raw<Question | null>(null);
  read = $state.raw<Read | null>(null);
  /** The repeater as logged in to, with the path found (MESH-36). */
  repeater = $state.raw<Contact | null>(null);
  /** The companion's own position, null where it has none (MAP-49). */
  companionAt = $state.raw<{ lat: number; lon: number } | null>(null);
  /** What happened on the air lately, newest last, each numbered (MESH-150, MAP-54). */
  air = $state.raw<{ id: number; air: Air }[]>([]);

  readonly battery = $derived(this.millivolts === null ? null : batteryOf(this.millivolts));
  /** A companion older than 1.15.0 (MESH-05). */
  readonly isOldCompanion = $derived.by(() => {
    const release = this.version === null ? null : readVersion(this.version)?.release;
    if (!release || typeof release === 'string') return false;
    return !isAtLeast(release, OLDEST_COMPANION);
  });
  /** The last heard first, filtered by name and key (MESH-20). */
  readonly repeaters = $derived.by(() => {
    const filter = this.filter.trim().toLowerCase();
    return this.contacts
      .filter(({ type }) => type === REPEATER)
      .filter(({ name, key }) => name.toLowerCase().includes(filter) || key.startsWith(filter))
      .sort((a, b) => b.heard - a.heard);
  });
  /** How it was connected, for what the page says while it waits (MESH-10). */
  via = $state<Transport | null>(null);
  readonly isConnected = $derived(this.phase !== 'idle' && this.phase !== 'connecting');

  /** The repeater logged in to and read, and the companion that reaches it; null before. */
  get session(): Session | null {
    return this.#session;
  }

  get companion(): Companion | null {
    return this.#companion;
  }

  #open: Open | null = null;
  #companion: Companion | null = null;
  #session: Session | null = null;
  #companionKey: Hex | null = null;
  #stop = new AbortController();
  #battery: ReturnType<typeof setInterval> | undefined;
  #answer: ((answer: Answer) => void) | null = null;
  #countdown: ReturnType<typeof setInterval> | undefined;

  /** MESH-10 to MESH-12, MESH-16, then the contacts. */
  async connect(transport: Transport): Promise<void> {
    this.via = transport;
    this.problem = null;
    this.phase = 'connecting';
    // Timed from when the user has chosen the device, to when it has answered (MESH-11).
    let time = (): void => undefined;
    const slow = new Promise<'slow'>((resolve) => {
      time = () =>
        void realClock.wait(CONNECT_MS).then(() => {
          resolve('slow');
        });
    });
    const opening = openLink(transport, () => {
      time();
    });
    const opened = await Promise.race([opening, slow]);
    // One that opens too late is closed again.
    if (opened === 'slow')
      void opening.then((late) => (typeof late === 'string' ? undefined : late.close()));
    if (typeof opened === 'string') {
      this.phase = 'idle';
      this.problem = { at: 'connect', why: opened };
      return;
    }
    this.#open = opened;
    // A companion let go says nothing more to the page (MESH-13).
    const companion: Companion = new Companion(opened.connection, realClock, {
      message: (message) => {
        if (this.#companion === companion) this.messages = [...this.messages, message];
      },
      lost: () => {
        if (this.#companion === companion) this.#lost();
      },
      air: (air) => {
        if (this.#companion !== companion) return;
        this.#heardAir(air);
        // During the login too, before the repeater is logged in to (MESH-151).
        if (air.kind === 'pathChanged' && air.key === (this.repeater?.key ?? this.chosen))
          void this.#pathChanged(air.key);
      },
      heard: (raw) => {
        const to = this.repeater?.key ?? this.chosen;
        const from = this.#companionKey;
        if (this.#companion !== companion || !to || !from) return;
        // Nothing else of what it hears is kept (MESH-155).
        const hash = passedOnBy(raw, to, from);
        if (hash) this.#heardAir({ kind: 'passedOn', hash });
      },
    });
    this.#companion = companion;
    const connected = await Promise.race([
      companion.connect(Math.floor(Date.now() / 1000)).catch(() => null),
      slow,
    ]);
    if (connected === null || connected === 'slow') {
      await this.#close();
      this.phase = 'idle';
      this.problem = { at: 'connect', why: connected ?? 'failed' };
      return;
    }
    this.name = connected.name;
    this.companionAt = connected.at;
    this.#companionKey = connected.key;
    this.version = connected.version;
    this.phase = 'connected';
    void this.#readBattery();
    this.#battery = setInterval(() => void this.#readBattery(), BATTERY_MS);
    await this.#readContacts();
    plan.go('pick');
  }

  async disconnect(): Promise<void> {
    await this.release();
    plan.go('connect');
  }

  /** The companion let go, and nothing of it kept. */
  async release(): Promise<void> {
    this.#stop.abort();
    this.#settle('leave');
    this.phase = 'idle';
    this.#reset();
    await this.#close();
  }

  /**
   * Another repeater starts from nothing, the plan's place, edits and limits included; a remembered
   * password is filled in (MESH-24, MESH-31).
   */
  choose(key: Hex | null): void {
    plan.clear();
    this.#session = null;
    this.chosen = key;
    this.problem = null;
    this.flood = false;
    this.read = null;
    this.repeater = null;
    this.log = [];
    this.air = [];
    const remembered = key === null ? null : stored(key);
    this.password = remembered ?? '';
    this.remember = remembered !== null;
  }

  /** Unticking forgets it at once (MESH-31). */
  setRemember(remember: boolean): void {
    this.remember = remember;
    if (!remember && this.chosen) {
      try {
        localStorage.removeItem(storageKey(this.chosen));
      } catch {
        // Without storage nothing was kept.
      }
    }
  }

  /** The list, read again (MESH-25). */
  async backToList(): Promise<void> {
    this.#stop.abort();
    this.choose(null);
    this.phase = 'connected';
    plan.go('pick');
    await this.#readContacts();
  }

  /** MESH-30 to MESH-37, then the read (MESH-61 to MESH-70). */
  async logIn(): Promise<void> {
    const companion = this.#companion;
    const contact = this.contacts.find(({ key }) => key === this.chosen);
    if (!companion || !contact) return;
    this.problem = null;
    this.phase = 'loggingIn';
    this.#stop = new AbortController();
    const signal = this.#stop.signal;
    const isFlood = this.flood;
    // The tick is for this login alone (MESH-34).
    this.flood = false;
    // Its path is forgotten: none is drawn while the flood goes (MAP-52, MAP-90).
    if (isFlood)
      this.contacts = this.contacts.map((one) =>
        one.key === contact.key ? { ...one, path: 'unknown' } : one,
      );
    try {
      const login = await logIn(companion, contact, this.password, { isFlood, signal });
      // Stopped meanwhile: Stop or leaving has set the phase, and nothing is kept.
      if (signal.aborted) return;
      if (login.as !== 'admin') {
        this.phase = 'connected';
        this.problem = { at: 'login', why: login.as === 'guest' ? 'guest' : 'unanswered' };
        return;
      }
      this.#keepPassword(contact.key);
      this.repeater = login.contact;
      await this.#read(companion, login.contact, signal);
    } catch (error) {
      // Stop, leaving or the loss has set the phase already.
      if (!(error instanceof Stopped || error instanceof Lost)) throw error;
    }
  }

  /** A new admin password, set on the repeater; kept as the old one was, if it was (MESH-31). */
  usePassword(password: string): void {
    this.password = password;
    if (this.repeater) this.#keepPassword(this.repeater.key);
  }

  /** A new name, shown at once, also in the list (MESH-131). */
  rename(name: string): void {
    const key = this.repeater?.key;
    if (!key || !this.repeater) return;
    this.repeater = { ...this.repeater, name };
    this.contacts = this.contacts.map((contact) =>
      contact.key === key ? { ...contact, name } : contact,
    );
  }

  /** After a refusal, read into the review again, still logged in (MESH-113). */
  async readAgain(): Promise<void> {
    const companion = this.#companion;
    const contact = this.repeater;
    if (!companion || !contact) return;
    this.problem = null;
    this.#stop = new AbortController();
    try {
      await this.#read(companion, contact, this.#stop.signal);
    } catch (error) {
      if (!(error instanceof Stopped || error instanceof Lost)) throw error;
    }
  }

  /** Stop takes effect at once (MESH-56). */
  stop(): void {
    this.#stop.abort();
    this.#settle('leave');
    if (this.phase === 'loggingIn' || this.phase === 'reading') this.phase = 'connected';
  }

  /** The user's answer to a question (MESH-66). */
  answer(answer: Answer): void {
    this.#settle(answer);
  }

  async #read(companion: Companion, contact: Contact, signal: AbortSignal): Promise<void> {
    this.phase = 'reading';
    // The regions of the place are asked for by name where the list may lack them (MESH-70).
    if (contact.at) await plan.put(contact.at);
    const wanted = [...plan.regions.map(({ name }) => name), ...plan.custom];
    const session = new Session(contact, this.password, {
      companion,
      clock: realClock,
      signal,
      report: (log) => {
        this.log = log;
      },
      moved: (moved) => {
        this.#takePath(moved);
      },
    });
    const end = await readRepeater(session, wanted, (command) => this.#ask(command));
    if (signal.aborted) return;
    this.#session = session;
    this.repeater = session.contact;
    if (end.end === 'read') {
      this.read = end.read;
      const { place } = end.read.standing;
      if (place && place !== contact.at) await plan.put(place);
      this.phase = 'read';
      plan.go('review');
    } else if (end.end === 'refused') {
      this.phase = 'connected';
      this.problem = { at: 'read', why: 'refused', found: end.found };
    } else if (end.end === 'silent') {
      this.phase = 'connected';
      this.problem = { at: 'read', why: 'silent', command: end.command };
    }
  }

  /** Asked over the console; left alone for 10 s it is unknown, but `ver` waits (MESH-66). */
  #ask(command: string): Promise<Answer> {
    return new Promise((resolve) => {
      const isVer = command === 'ver';
      this.question = { command, left: isVer ? null : QUESTION_S };
      this.#answer = resolve;
      if (isVer) return;
      this.#countdown = setInterval(() => {
        const left = (this.question?.left ?? 1) - 1;
        if (left <= 0) this.#settle('leave');
        else if (this.question) this.question = { ...this.question, left };
      }, 1000);
    });
  }

  #settle(answer: Answer): void {
    clearInterval(this.#countdown);
    this.question = null;
    this.#answer?.(answer);
    this.#answer = null;
  }

  /** Stored only after a login as admin, under the repeater's key (MESH-31). */
  #keepPassword(key: Hex): void {
    if (!this.remember) return;
    try {
      localStorage.setItem(storageKey(key), this.password);
    } catch {
      // Without storage it is not kept, and the box says nothing more.
    }
  }

  async #readContacts(): Promise<void> {
    try {
      const contacts = await this.#companion?.contacts();
      if (contacts) {
        this.contacts = contacts;
        this.contactsAt = Math.floor(Date.now() / 1000);
      } else this.problem = { at: 'contacts', why: 'unanswered' };
    } catch (error) {
      if (!(error instanceof Lost)) throw error;
    }
  }

  async #readBattery(): Promise<void> {
    try {
      const millivolts = await this.#companion?.battery();
      if (millivolts !== undefined) this.millivolts = millivolts;
    } catch (error) {
      if (!(error instanceof Lost)) throw error;
    }
  }

  /** What runs stops; what was answered stays in the log (MESH-13). */
  #lost(): void {
    this.#settle('leave');
    clearInterval(this.#battery);
    this.phase = 'idle';
    this.problem = { at: 'link', why: 'lost' };
    this.#companion?.close();
    this.#companion = null;
    void this.#open?.close();
    this.#open = null;
    // A screen of its own, with Connect again; the history stays (UI-82).
    plan.go('connect');
  }

  async #close(): Promise<void> {
    clearInterval(this.#battery);
    const open = this.#open;
    this.#open = null;
    this.#companion?.close();
    this.#companion = null;
    await open?.close();
  }

  /** The new path replaces the old, read from the contacts (MESH-151). */
  async #pathChanged(key: Hex): Promise<void> {
    const found = await this.#companion
      ?.contacts()
      .then((contacts) => contacts?.find((one) => one.key === key))
      .catch(() => undefined);
    if (!found) return;
    if (this.#session?.contact.key === key)
      this.#session.contact = { ...this.#session.contact, path: found.path };
    else this.#takePath(found);
  }

  #airs = 0;
  #heardAir(air: Air): void {
    this.air = [...this.air.slice(1 - AIR_KEPT), { id: ++this.#airs, air }];
  }

  /** One path for the repeater wherever it is shown: the list, the repeater, the map (MAP-90). */
  #takePath({ key, path }: Contact): void {
    if (this.repeater?.key === key) this.repeater = { ...this.repeater, path };
    this.contacts = this.contacts.map((one) => (one.key === key ? { ...one, path } : one));
  }

  #reset(): void {
    this.choose(null);
    this.problem = null;
    this.name = null;
    this.companionAt = null;
    this.version = null;
    this.millivolts = null;
    this.contacts = [];
    this.messages = [];
  }
}

export const remote = new Remote();

/** The path, with every contact a hop's hash matches named, and none guessed (MESH-22, MESH-23). */
export function pathText({ path }: Contact): string {
  const t = texts.existing.path;
  if (path === 'unknown') return t.unknown;
  if (path.length === 0) return t.direct;
  return t.via(
    path.map((hop) => {
      const names = hopNames(hop, remote.contacts);
      return names.length === 0 ? t.unknownHop(hop) : t.either(names);
    }),
  );
}

/** Leaving the task while connected asks first, and then lets the companion go (MESH-14). */
plan.guards.add((to) => {
  const isWithin = plan.task === 'existing' && (STEPS.existing as readonly Step[]).includes(to);
  if (!remote.isConnected || isWithin) return true;
  if (!confirm(texts.existing.leave)) return false;
  void remote.release();
  return true;
});

// Closing the tab or going elsewhere while connected asks too (MESH-14).
addEventListener('beforeunload', (event) => {
  if (remote.isConnected) event.preventDefault();
});
