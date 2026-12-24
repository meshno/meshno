// The user's companion, over a link that is open, and what it carries to a repeater (chapter 07,
// "Companion" and "One request at a time" to "Waiting and asking again"). The link and the clock
// are passed in, so that it can be tested on a simulated companion. Unproven on a radio.
import {
  ask,
  readAnswer,
  replyTo,
  goesUntagged,
  Tags,
  type Answer,
  type Contact,
  type Health,
  type Hex,
} from '../domain/companion';
import { KEY_BYTES, PAGE } from '../domain/timing';
import type { Clock } from './usb';

export interface Link {
  /** Rejects when the connection is lost. */
  write(frame: Uint8Array): Promise<void>;
  /** Each frame as it comes; null when the connection is lost. */
  listen(heard: (frame: Uint8Array | null) => void): void;
}

/** A message that is no reply to the page: from a contact, or on a channel (MESH-15). */
export type Message = { from: Hex; text: string } | { channel: number; text: string };

/** What happens on the air for a request, as it happens (MESH-150, MESH-151). */
export type Air =
  /** A sending left, along the path or as a flood, with the companion's estimate, ms. */
  | { kind: 'out'; isFlood: boolean; expected: number }
  /** Its answer came: along a path (null), or by flood over so many hops; undefined not said. */
  | { kind: 'back'; hops: number | null | undefined }
  /** It was not answered in time. */
  | { kind: 'unanswered' }
  /** Given up: stopped, or the link lost. */
  | { kind: 'ended' }
  /** A contact's path changed. */
  | { kind: 'pathChanged'; key: Hex }
  /** Our flood passed on by a repeater, by its hash (MESH-155). */
  | { kind: 'passedOn'; hash: Hex };

export interface Events {
  message(message: Message): void;
  /** Once, when the link is lost, and not after `close` (MESH-13). */
  lost(): void;
  air?(air: Air): void;
  /** Each packet the companion heard; looked at only for our own flood (MESH-155). */
  heard?(raw: Uint8Array): void;
}

/** A reply, and how well the companion heard it, in dB (MESH-141). */
export interface Reply {
  text: string;
  snr: number;
  /** How many sendings had gone when it came (MESH-57). */
  sendings: number;
  /** The last went as a flood (MAP-90). */
  isFlood: boolean;
}

export interface Connected {
  name: string | null;
  /** Its own position, null where it has none (MAP-49). */
  at: { lat: number; lon: number } | null;
  /** Its public key, whose hash its own packets carry. */
  key: Hex | null;
  /** As the companion names it, `v1.18.0`; null if it did not say (MESH-05). */
  version: string | null;
}

export type Login = 'admin' | 'guest' | 'none';

/** The link was lost: whatever was running ends (MESH-13). */
export class Lost extends Error {}
/** The user stopped: what was in flight is given up (MESH-56). */
export class Stopped extends Error {}

/** For an answer from the companion itself. */
const ANSWER_MS = 8000;
/** The contact list, for each contact as it comes one by one, and forgetting a path (MESH-53). */
const CONTACTS_MS = 8000;
const FORGET_MS = 5000;
/** A page of neighbours is waited for this many times as long as a command (TIME-51). */
const PAGE_SCALE = 1.5;
/** Between the sendings of a command, ms (MESH-51). */
const GAPS = [500, 1000, 2000];

/** How long a request waits: twice the companion's estimate and 3 s, but at least 8 s, or 3 s for a login (MESH-50). */
export const waitFor = (expected: number, isLogin = false): number =>
  Math.max(2 * expected + 3000, isLogin ? 3000 : 8000);

type Take<T> = (answer: Answer) => T | undefined;

export class Companion {
  readonly #link: Link;
  readonly #clock: Clock;
  readonly #events: Events;
  readonly #tags: Tags;
  /** Answers not yet taken by what waits; emptied as each request starts (MESH-44). */
  #inbox: Answer[] = [];
  readonly #wakers = new Set<() => void>();
  #isLost = false;
  #isClosed = false;
  /** The one request open; the next waits for it (MESH-40). */
  #queue: Promise<unknown> = Promise.resolve();
  /** The repeater whose replies are awaited, as its key's first 6 bytes. */
  #from: Hex | null = null;
  #isDraining = false;
  #isWaiting = false;
  #onSync: ((answer: Answer) => void) | null = null;
  /** How the last reply to the page came (MESH-150). */
  #hops: number | null | undefined = undefined;

  constructor(link: Link, clock: Clock, events: Events, tags = new Tags()) {
    this.#link = link;
    this.#clock = clock;
    this.#events = events;
    this.#tags = tags;
    link.listen((frame) => {
      if (frame === null) this.#lose();
      else this.#hear(readAnswer(frame));
    });
  }

  get isLost(): boolean {
    return this.#isLost;
  }

  /** Let go by the page: what runs ends as lost, but the loss is not told (MESH-13). */
  close(): void {
    this.#isClosed = true;
    this.#lose();
  }

  /** Its version and name, and its clock set from the computer's (MESH-05, MESH-12). */
  connect(seconds: number): Promise<Connected | null> {
    return this.#one(async () => {
      const device = await this.#exchange(ask.deviceQuery(), (a) =>
        a.kind === 'device' ? a : undefined,
      );
      if (!device) return null;
      const self = await this.#exchange(ask.appStart(), (a) => (a.kind === 'self' ? a : undefined));
      // Refused, it is ahead already, which is no error (MESH-12).
      await this.#exchange(ask.setTime(seconds), isDone);
      // What waited in its queue before, so that it neither fills nor is lost (MESH-15).
      void this.#drain();
      return {
        name: self?.name ?? null,
        at: self?.at ?? null,
        key: self?.key ?? null,
        version: device.version,
      };
    });
  }

  /** Its clock set from the computer's; refused, it is ahead already (MESH-12, MESH-123). */
  setClock(seconds: number): Promise<void> {
    return this.#one(async () => {
      await this.#exchange(ask.setTime(seconds), isDone);
    });
  }

  /** In millivolts, or null if it did not say (MESH-16). */
  battery(): Promise<number | null> {
    return this.#one(async () => {
      const answer = await this.#exchange(ask.battery(), (a) =>
        a.kind === 'battery' ? a : undefined,
      );
      return answer?.millivolts ?? null;
    });
  }

  /** All its contacts; asked twice, null if neither was answered (MESH-53). */
  contacts(): Promise<Contact[] | null> {
    return this.#one(async () => {
      for (let i = 0; i < 2; i++) {
        const contacts: Contact[] = [];
        // Nothing of an attempt that was cut short counts for the next.
        this.#inbox = [];
        await this.#write(ask.contacts());
        for (;;) {
          const answer = await this.#next(
            (a) =>
              a.kind === 'contact' || a.kind === 'contactsEnd' || a.kind === 'error'
                ? a
                : undefined,
            CONTACTS_MS,
            null,
          );
          if (answer?.kind === 'contact') contacts.push(answer.contact);
          else if (answer?.kind === 'contactsEnd') return contacts;
          else break;
        }
      }
      return null;
    });
  }

  /** The way to a contact forgotten, so that the next login floods; asked twice (MESH-33, MESH-53). */
  forgetPath(key: Hex): Promise<boolean> {
    return this.#one(async () => {
      for (let i = 0; i < 2; i++) {
        const answer = await this.#exchange(ask.resetPath(key), isDone, FORGET_MS);
        if (answer) return answer.kind === 'ok';
      }
      return false;
    });
  }

  /** Sent once; whether it flooded, as the companion says (MESH-30, MESH-32). */
  login(key: Hex, password: string, signal: AbortSignal): Promise<{ as: Login; isFlood: boolean }> {
    return this.#one(async () => {
      const from = key.slice(0, 12);
      const answer = await this.#request(
        key,
        () => ask.login(key, password),
        (a) =>
          (a.kind === 'login' || a.kind === 'loginFailed') && a.from === from ? a : undefined,
        { sendings: 1, isLogin: true, signal },
      );
      const as: Login =
        answer.value?.kind === 'login' ? (answer.value.isAdmin ? 'admin' : 'guest') : 'none';
      return { as, isFlood: answer.isFlood };
    });
  }

  /**
   * A command, tagged unless MESH-42 says, sent up to four times or once; the reply without its
   * tag, or null (MESH-41 to MESH-52). A line typed in the console goes as typed, once.
   */
  command(
    key: Hex,
    command: string,
    signal: AbortSignal,
    { isOnce = false, isTyped = false } = {},
  ): Promise<Reply | null> {
    return this.#one(async () => {
      const tags: string[] = [];
      const isTagged = !isTyped && !goesUntagged(command);
      const from = key.slice(0, 12);
      const answer = await this.#request(
        key,
        (attempt) => {
          const tag = isTagged ? this.#tags.next() : null;
          if (tag) tags.push(tag);
          return ask.command(key, tag ? `${tag}|${command}` : command, attempt);
        },
        (a) => {
          if (a.kind !== 'message' || !a.isCommand || a.from !== from) return undefined;
          const text = replyTo(a.text, tags, command);
          return text === null ? undefined : { text, snr: a.snr, sendings: tags.length || 1 };
        },
        { sendings: isOnce || isTyped ? 1 : 4, isLogin: false, signal },
      );
      return answer.value && { ...answer.value, isFlood: answer.isFlood };
    });
  }

  /**
   * One that never answers, as typed and once; whether the companion sent it, as its reply is not
   * waited for (MESH-120, MESH-144).
   */
  send(key: Hex, command: string, signal: AbortSignal): Promise<boolean> {
    return this.#one(async () => {
      await this.#write(ask.command(key, command, 0), signal);
      const sent = await this.#next(
        (a) => (a.kind === 'sent' || a.kind === 'error' ? a : undefined),
        ANSWER_MS,
        signal,
      );
      return sent?.kind === 'sent';
    });
  }

  /**
   * A page of the repeater's neighbours from `offset`, as its bytes, or null; waited for one and a
   * half times as long as a command, and asked up to four times (TIME-50, TIME-51). An answer to
   * an earlier sending counts, by its tag (MESH-50).
   */
  neighbours(
    key: Hex,
    offset: number,
    signal: AbortSignal,
  ): Promise<{ data: Uint8Array; sendings: number } | null> {
    return this.#one(async () => {
      const tags: number[] = [];
      const answer = await this.#request(
        key,
        () =>
          ask.neighbours(key, {
            offset,
            count: PAGE,
            keyBytes: KEY_BYTES,
            random: [...crypto.getRandomValues(new Uint8Array(4))],
          }),
        (a) =>
          a.kind === 'binary' && tags.includes(a.tag)
            ? { data: a.data, sendings: tags.length }
            : undefined,
        {
          sendings: 4,
          isLogin: false,
          signal,
          scale: PAGE_SCALE,
          onSent: (tag) => tags.push(tag),
        },
      );
      return answer.value;
    });
  }

  /**
   * The time since the repeater started, s, and how it fares; asked again as a command is
   * (MESH-53, MESH-61, MESH-154).
   */
  status(
    key: Hex,
    signal: AbortSignal,
  ): Promise<{ upSeconds: number; health: Health | null } | null> {
    return this.#one(async () => {
      const from = key.slice(0, 12);
      const answer = await this.#request(
        key,
        () => ask.status(key),
        (a) =>
          a.kind === 'status' && a.from === from
            ? { upSeconds: a.upSeconds, health: a.health }
            : undefined,
        { sendings: 4, isLogin: false, signal },
      );
      return answer.value;
    });
  }

  /** One request after another (MESH-40); a lost link refuses what comes next. */
  #one<T>(request: () => Promise<T>): Promise<T> {
    const next = this.#queue.then(() => {
      if (this.#isLost) throw new Lost();
      this.#inbox = [];
      return request();
    });
    this.#queue = next.catch(() => undefined);
    return next;
  }

  /** A frame to the companion and its own answer, or null. */
  async #exchange<T>(frame: Uint8Array, take: Take<T>, ms = ANSWER_MS): Promise<T | null> {
    await this.#write(frame);
    return this.#next(take, ms, null);
  }

  /**
   * To the repeater: each sending is followed by the companion's estimate, then the wait for the
   * answer; between them a gap, in which an answer to an earlier one still counts (MESH-50, MESH-51).
   */
  async #request<T>(
    key: Hex,
    frameOf: (attempt: number) => Uint8Array,
    take: Take<T>,
    {
      sendings,
      isLogin,
      signal,
      scale = 1,
      onSent,
    }: {
      sendings: number;
      isLogin: boolean;
      signal: AbortSignal;
      /** Of MESH-50's wait. */
      scale?: number;
      onSent?: (tag: number) => void;
    },
  ): Promise<{ value: T | null; isFlood: boolean }> {
    this.#from = key.slice(0, 12);
    let isFlood = false;
    try {
      for (let attempt = 0; attempt < sendings; attempt++) {
        if (attempt > 0) {
          const early = await this.#next(take, GAPS[attempt - 1] ?? 0, signal);
          if (early !== null) {
            // An answer to the sending before, late: it was answered after all (MESH-50).
            this.#events.air?.({ kind: 'back', hops: this.#hops });
            return { value: early, isFlood };
          }
        }
        // Its answer may come before the companion's `sent` is taken.
        this.#hops = undefined;
        await this.#write(frameOf(attempt), signal);
        const sent = await this.#next(
          (a) => (a.kind === 'sent' || a.kind === 'error' ? a : undefined),
          ANSWER_MS,
          signal,
        );
        // Refused by the companion, or not taken: this sending is unanswered.
        if (sent?.kind !== 'sent') continue;
        isFlood = sent.isFlood;
        onSent?.(sent.tag);
        this.#events.air?.({ kind: 'out', isFlood, expected: sent.expected });
        const value = await this.#next(take, scale * waitFor(sent.expected, isLogin), signal);
        this.#events.air?.(
          value === null ? { kind: 'unanswered' } : { kind: 'back', hops: this.#hops },
        );
        if (value !== null) return { value, isFlood };
      }
      return { value: null, isFlood };
    } catch (error) {
      this.#events.air?.({ kind: 'ended' });
      throw error;
    } finally {
      this.#from = null;
    }
  }

  async #write(frame: Uint8Array, signal: AbortSignal | null = null): Promise<void> {
    if (signal?.aborted) throw new Stopped();
    if (this.#isLost) throw new Lost();
    try {
      await this.#link.write(frame);
    } catch {
      this.#lose();
      throw new Lost();
    }
  }

  /** The first answer `take` accepts, from what came or what comes within `ms`; null after. */
  async #next<T>(take: Take<T>, ms: number, signal: AbortSignal | null): Promise<T | null> {
    const deadline = this.#clock.now() + ms;
    for (;;) {
      for (const [i, answer] of this.#inbox.entries()) {
        const value = take(answer);
        if (value !== undefined) {
          this.#inbox.splice(i, 1);
          return value;
        }
      }
      if (this.#isLost) throw new Lost();
      if (signal?.aborted) throw new Stopped();
      const left = deadline - this.#clock.now();
      if (left <= 0) return null;
      await new Promise<void>((resolve) => {
        const wake = (): void => {
          this.#wakers.delete(wake);
          signal?.removeEventListener('abort', wake);
          resolve();
        };
        this.#wakers.add(wake);
        signal?.addEventListener('abort', wake);
        void this.#clock.wait(left).then(wake);
      });
    }
  }

  #hear(answer: Answer): void {
    if (answer.kind === 'messageWaiting') {
      void this.#drain();
      return;
    }
    if (answer.kind === 'message' || answer.kind === 'channel' || answer.kind === 'noMoreMessages')
      this.#onSync?.(answer);
    if (answer.kind === 'pathUpdated') this.#events.air?.({ kind: 'pathChanged', key: answer.key });
    if (answer.kind === 'heard') {
      this.#events.heard?.(answer.raw);
      return;
    }
    if (answer.kind === 'message') {
      // A reply to the page goes to what waits for it; one that comes late is dropped (MESH-44).
      if (answer.isCommand && answer.from === this.#from) {
        this.#hops = answer.hops;
        this.#inbox.push(answer);
      } else if (!answer.isCommand) this.#events.message({ from: answer.from, text: answer.text });
    } else if (answer.kind === 'channel') {
      if (answer.text !== null) this.#events.message({ channel: answer.index, text: answer.text });
    } else if (
      answer.kind !== 'other' &&
      answer.kind !== 'noMoreMessages' &&
      answer.kind !== 'pathUpdated'
    )
      this.#inbox.push(answer);
    for (const wake of [...this.#wakers]) wake();
  }

  /**
   * Messages are fetched one by one until there are none, which is how a reply reaches the page;
   * it is the one thing asked while a request is open (MESH-15, `MyMesh.cpp:1415-1423`).
   */
  async #drain(): Promise<void> {
    if (this.#isDraining) {
      this.#isWaiting = true;
      return;
    }
    this.#isDraining = true;
    try {
      do {
        let answer: Answer | null;
        do answer = await this.#sync();
        while (answer?.kind === 'message' || answer?.kind === 'channel');
      } while (this.#isStillWaiting());
    } catch {
      // Lost: what runs is told by its own wait.
    } finally {
      this.#isDraining = false;
    }
  }

  /** Whether a push came while fetching, so that there may be more. */
  #isStillWaiting(): boolean {
    const isWaiting = this.#isWaiting && !this.#isLost;
    this.#isWaiting = false;
    return isWaiting;
  }

  async #sync(): Promise<Answer | null> {
    const sync: { heard: Answer | null; wake: () => void } = {
      heard: null,
      wake: () => undefined,
    };
    this.#onSync = (answer) => {
      sync.heard = answer;
      sync.wake();
    };
    try {
      await this.#write(ask.nextMessage());
      if (!sync.heard) {
        await new Promise<void>((resolve) => {
          sync.wake = resolve;
          void this.#clock.wait(ANSWER_MS).then(resolve);
        });
      }
      return sync.heard;
    } finally {
      this.#onSync = null;
    }
  }

  #lose(): void {
    if (this.#isLost) return;
    this.#isLost = true;
    for (const wake of [...this.#wakers]) wake();
    if (!this.#isClosed) this.#events.lost();
  }
}

const isDone: Take<Answer> = (a) => (a.kind === 'ok' || a.kind === 'error' ? a : undefined);
