// The simulated mesh, running: companions send to channels and to each other now and then, and what
// comes of each packet is kept and told to whoever draws it.
import { kmToPoint } from '../domain/geo';
import type { ResolvedSettings } from '../domain/settings';
import { Air } from './air';
import {
  encryptedBytes,
  Mesh,
  randomFrom,
  type MeshEvent,
  type MeshOptions,
  type Packet,
} from './mesh';
import { meshOf, type MadeNodes } from './nodes';

/** A packet that a companion sent, and what came of it so far. */
export interface Message {
  id: number;
  type: Packet['type'];
  isDirect: boolean;
  from: number;
  /** Null for a channel. */
  to: number | null;
  /** The same for all of a conversation. */
  thread: number;
  /** Of each hop in its path. */
  hashBytes: number;
  /** The region it is sent to, or none. */
  region: string | null;
  /** The most repeaters in a row that passed it on. */
  hops: number;
  /** How many receptions of it were lost at repeaters. */
  lost: number;
  /** From whom each node has it, by the copy it went by. */
  sources: Map<number, number>;
  /** The repeaters that passed it on, and from whom each had it: the path it took. Last, where it is
   *  for one, that one. */
  route: { from: number; to: number }[];
  isOver: boolean;
  /** Of a text in a conversation: which try it is, and whether its ack came. Of an answer: to
   *  which try. */
  attempt: number;
  isAcked: boolean;
}

export interface Shown {
  /** A node has the message now, and sends it or has sent it. */
  node: (index: number, message: Message, isSending?: boolean) => void;
  /** A packet goes out to one that can hear it, on the air for `ms`. */
  packet: (message: Message, from: number, to: number, ms: number) => void;
  /** That packet did not get through. */
  lost: (message: Message, from: number, to: number) => void;
  /** Nobody passes it on any more. */
  over: (message: Message) => void;
}

/**
 * The nodes in a row from its sender: to whom it is for, once there, else the longest it has been
 * passed on.
 */
export function pathOf({ from, to, route }: Pick<Message, 'from' | 'to' | 'route'>): number[] {
  const paths = new Map([[from, [from]]]);
  // Each comes after the one it had it from.
  for (const one of route) paths.set(one.to, [...(paths.get(one.from) ?? []), one.to]);
  const there = to === null ? undefined : paths.get(to);
  return there ?? [...paths.values()].reduce((a, b) => (b.length > a.length ? b : a));
}

/** How a repeater's air is, over about the last minute, and what it may still send. */
export interface Load {
  /** The parts of the time that it hears or sends, and that it sends. */
  busy: number;
  own: number;
  /** Of what the duty cycle lets it send. */
  left: number;
}

/** Between two messages, ms, from and to. */
const BETWEEN = [10_000, 18_000] as const;
/** The first this many come sooner, so that there is something to see at once. */
const EAGER = 5;
const EAGER_BETWEEN = [800, 2500] as const;
/** How many are kept, a conversation as one. */
const KEPT = 30;
/** Of a short text with its sender's name to a channel, and of one to a companion, encrypted. */
const CHANNEL_BYTES = 51;
const TEXT_BYTES = encryptedBytes(5 + 40);
/** How many of what companions send begin a conversation. */
const TALKS = 0.2;
/** Its texts, by turns; between an ack and the next text, ms; and how often one is tried. */
const TURNS = 4;
const TURN_MS = 4000;
const TRIES = 3;
/** An ack is waited for this many times as long as the firmware reckons: by flood it takes longer. */
const PATIENCE = 2;
/** With one of the nearest this many companions of the country, further away than this, km. */
const CONTACTS = 8;
const CONTACT_KM = 10;

/** Two companions that write to each other, by turns. */
interface Talk {
  from: number;
  to: number;
  thread: number;
  turns: number;
  /** The tries of the present text: an ack of any, however late, will do. */
  tries: number[];
  /** Whether the last went direct; until when its ack is waited for, or when the next text goes. */
  isDirect: boolean;
  until: number;
}

/** No one is told. */
const NOTHING = (): void => undefined;
const NOBODY: Shown = { node: NOTHING, packet: NOTHING, lost: NOTHING, over: NOTHING };
/** The story goes the same each time. */
export const STORY_SEED = 1;

/** Who passes one companion's message on when nobody else sends, as the story has it (UI-90). */
export function toldAlone(
  made: Pick<MadeNodes, 'nodes' | 'losses'>,
  settingsOf: (country: string) => ResolvedSettings,
  from: number,
  region: string | null,
): number[] {
  const how = { seed: STORY_SEED, hasRegions: region !== null, isQuiet: true };
  const run = new Run(made, settingsOf, NOBODY, how);
  const message = run.say(from, region);
  while (!message.isOver) run.advance(1000);
  return message.route.map(({ to }) => to);
}

export class Run {
  readonly links: readonly { from: number; to: number }[];
  /** The newest first. */
  messages: readonly Message[] = [];
  readonly #mesh: Mesh;
  readonly #made: Pick<MadeNodes, 'nodes' | 'losses'>;
  readonly #companions: number[];
  readonly #hearers = new Map<number, number[]>();
  readonly #air: Air;
  readonly #random: () => number;
  readonly #hasRegions: boolean;
  readonly #shown: Shown;
  #talks: Talk[] = [];
  #threads = 0;
  #next: number;

  constructor(
    made: Pick<MadeNodes, 'nodes' | 'losses'>,
    settingsOf: (country: string) => ResolvedSettings,
    shown: Shown,
    /** The same seed has the same companions send at the same times, with regions or without. */
    /** `isQuiet`: nobody sends but by `say`. */
    { seed, hasRegions, isQuiet = false }: { seed: number; hasRegions: boolean; isQuiet?: boolean },
  ) {
    const [first] = made.nodes;
    if (!first) throw new Error('no nodes');
    const { bandwidth, spreadingFactor, codingRate } = settingsOf(first.country);
    const radio: MeshOptions['radio'] = {
      bandwidth: bandwidth.value,
      spreadingFactor: spreadingFactor.value,
      codingRate: codingRate.value,
    };
    this.#made = made;
    this.#shown = shown;
    this.#random = randomFrom(seed);
    this.#hasRegions = hasRegions;
    this.#next = isQuiet ? Infinity : 0;
    this.#mesh = new Mesh({
      ...meshOf(made, settingsOf, hasRegions),
      radio,
      seed,
      onEvent: (event) => {
        this.#take(event);
      },
    });
    const links = this.#mesh.links();
    for (const { from, to } of links)
      this.#hearers.set(from, [...(this.#hearers.get(from) ?? []), to]);
    this.#air = new Air(made.nodes.length, (index) => this.#hearers.get(index) ?? []);
    this.links = links.filter(({ from, to }) => from < to);
    this.#companions = made.nodes.flatMap(({ kind }, i) =>
      kind === 'companion' && this.#hearers.has(i) ? [i] : [],
    );
  }

  loadOf(index: number): Load {
    return {
      busy: this.#air.busy(index, this.#mesh.now),
      own: this.#air.own(index, this.#mesh.now),
      left: this.#mesh.allowanceLeft(index),
    };
  }

  /** Whether two companions still write to each other in a thread. */
  isTalking(thread: number): boolean {
    return this.#talks.some((talk) => talk.thread === thread);
  }

  /** Has a companion send to a channel now; its message is given back. */
  say(from: number, region: string | null): Message {
    const thread = ++this.#threads;
    this.#mesh.flood(from, { type: 'channel', region, payloadBytes: CHANNEL_BYTES, thread });
    const [message] = this.messages;
    if (!message) throw new Error('nothing was sent');
    return message;
  }

  /** Whom a node reaches. */
  hearersOf(index: number): readonly number[] {
    return this.#hearers.get(index) ?? [];
  }

  /** Lets `ms` pass, and has a companion send when it is time. */
  advance(ms: number): void {
    this.#mesh.advance(ms);
    for (const message of this.messages) {
      if (message.isOver || this.#mesh.isUnderWay(message.id)) continue;
      message.isOver = true;
      this.#shown.over(message);
    }
    for (const talk of this.#talks) this.#goOn(talk);
    this.#talks = this.#talks.filter(({ turns }) => turns > 0);
    if (this.#mesh.now >= this.#next) this.#send();
  }

  #send(): void {
    const [low, high] = this.#threads < EAGER ? EAGER_BETWEEN : BETWEEN;
    this.#next = this.#mesh.now + low + this.#random() * (high - low);
    const from = this.#companions[Math.floor(this.#random() * this.#companions.length)];
    const which = this.#random();
    const isTalk = this.#random() < TALKS;
    if (from === undefined) return;
    const thread = ++this.#threads;
    const contacts = isTalk ? this.#contactsOf(from) : [];
    const to = contacts[Math.floor(which * contacts.length)];
    if (to !== undefined) {
      const talk = { from, to, thread, turns: TURNS, tries: [], isDirect: false, until: 0 };
      this.#talks.push(talk);
      this.#goOn(talk);
      return;
    }
    const scopes = this.#hasRegions ? (this.#made.nodes[from]?.scopes ?? []) : [];
    const region = scopes[Math.floor(which * scopes.length)] ?? null;
    this.#mesh.flood(from, { type: 'channel', region, payloadBytes: CHANNEL_BYTES, thread });
  }

  /** The nearest companions of the same country that it can reach, but for those next door. */
  #contactsOf(index: number): number[] {
    const own = this.#made.nodes[index];
    if (!own) return [];
    const [lon, lat] = own.at;
    return this.#companions
      .flatMap((other) => {
        const node = this.#made.nodes[other];
        if (!node || node.country !== own.country) return [];
        const km = kmToPoint({ lat, lon }, node.at);
        return km >= CONTACT_KM ? [{ other, km }] : [];
      })
      .sort((a, b) => a.km - b.km)
      .map(({ other }) => other)
      .filter((other) => this.#regionBetween(index, other) !== null)
      .slice(0, CONTACTS);
  }

  /** The smallest region both are inside whose repeaters reach from one to the other, or null. */
  #regionBetween(from: number, to: number): string | null {
    const others = this.#made.nodes[to]?.scopes ?? [];
    const shared = (this.#made.nodes[from]?.scopes ?? []).filter((one) => others.includes(one));
    return shared.findLast((region) => this.#reaches(from, to, region)) ?? null;
  }

  #reaches(from: number, to: number, region: string): boolean {
    const reached = new Set([from]);
    for (const node of reached) {
      if (node !== from && !this.#made.nodes[node]?.regions.includes(region)) continue;
      if (node !== from && this.#made.nodes[node]?.kind === 'companion') continue;
      for (const hearer of this.#hearers.get(node) ?? []) reached.add(hearer);
      if (reached.has(to)) return true;
    }
    return false;
  }

  /**
   * The next text when the last was acked. One that was not in time is tried again, as the app
   * does: along the path it knows, but the last time by flood, the path forgotten (`docs/faq.md` 5.3).
   */
  #goOn(talk: Talk): void {
    const { from, to, thread, tries } = talk;
    if (this.#mesh.now < talk.until) return;
    if (tries.length === TRIES - 1 && talk.isDirect) this.#mesh.forgetPath(from, to);
    if (tries.length === TRIES) {
      talk.turns = 0;
      return;
    }
    const { id, timeout } = this.#mesh.text(from, to, {
      region: this.#hasRegions ? this.#regionBetween(from, to) : null,
      payloadBytes: TEXT_BYTES,
      thread,
    });
    tries.push(id);
    const sent = this.messages.find((message) => message.id === id);
    if (sent) sent.attempt = tries.length;
    talk.isDirect = sent?.isDirect ?? false;
    talk.until = this.#mesh.now + PATIENCE * timeout;
  }

  #acked(text: number): void {
    const acked = this.messages.find(({ id }) => id === text);
    if (acked) acked.isAcked = true;
    const talk = this.#talks.find(({ tries }) => tries.includes(text));
    if (!talk) return;
    [talk.from, talk.to] = [talk.to, talk.from];
    talk.turns--;
    talk.tries = [];
    talk.until = this.#mesh.now + TURN_MS;
  }

  #begin({ id, type, route, origin: from, to, thread, hashBytes, region, acks }: Packet): void {
    const answered = this.messages.find((one) => one.id === acks);
    const message: Message = {
      ...{ id, type, isDirect: route === 'direct', from, to, thread, hashBytes, region },
      hops: 0,
      lost: 0,
      sources: new Map<number, number>(),
      route: [],
      isOver: false,
      attempt: answered?.attempt ?? 1,
      isAcked: false,
    };
    this.messages = [message, ...this.messages].filter(
      (one) => one.thread > this.#threads - KEPT || this.isTalking(one.thread),
    );
  }

  /** Whether a node is one that goes by a packet: any for a flood, the next for a direct one. */
  #isFor(node: number, { route, path, to, hashBytes }: Packet): boolean {
    if (route === 'flood') return true;
    if (path.length === 0) return node === to;
    const { key, kind } = this.#made.nodes[node] ?? {};
    return kind !== 'companion' && key?.slice(0, 2 * hashBytes) === path[0];
  }

  #take(event: MeshEvent): void {
    const { node, packet } = event;
    if (event.kind === 'sent' || event.kind === 'ended')
      this.#air.change(node, event.kind === 'sent', event.at);
    if (event.kind === 'new') this.#begin(packet);
    else if (event.kind === 'acked') this.#acked(event.text);
    const message = this.messages.find(({ id }) => id === packet.id);
    if (!message) return;
    if (event.kind === 'sent') {
      const from = message.sources.get(node);
      // An ack that is sent twice is passed on by each once more.
      if (from !== undefined && !message.route.some(({ to }) => to === node))
        message.route.push({ from, to: node });
      message.hops = message.isDirect
        ? message.route.length
        : Math.max(message.hops, packet.path.length);
      this.#shown.node(node, message, true);
      for (const to of this.#hearers.get(node) ?? [])
        if (this.#isFor(to, packet)) this.#shown.packet(message, node, to, event.until - event.at);
    } else if (event.kind === 'ended') this.#shown.node(node, message, false);
    else if (event.kind === 'taken') {
      if (message.sources.has(node)) return;
      message.sources.set(node, event.from);
      this.#shown.node(node, message);
      // Whom it is for is the end of its path, though it passes nothing on.
      if (node === message.to) message.route.push({ from: event.from, to: node });
    } else if (event.kind === 'lost' && this.#isFor(node, packet)) {
      if (!this.#companions.includes(node)) message.lost++;
      this.#shown.lost(message, event.from, node);
    }
  }
}
