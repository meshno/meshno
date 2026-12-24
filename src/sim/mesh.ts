// A simulated mesh: nodes that wait, listen, send and pass on as repeater-v1.18.0 does, by flood
// and along a path. `repeater` is `examples/simple_repeater/MyMesh.cpp`, `chat` is
// `src/helpers/BaseChatMesh.cpp`. Time is simulated and chance is seeded, so that a run is the same
// each time.
import { airtimeOf, preambleOf, type Radio } from '../domain/timing';
import { DISTURBS, lowestSnr, scoreOf, snrOf } from './radio';

export interface NodeSettings {
  /** dBm, at the antenna. */
  power: number;
  txDelay: number;
  directTxDelay: number;
  rxDelay: number;
  /** Percent. */
  dutyCycle: number;
  floodMax: number;
  floodMaxUnscoped: number;
  floodMaxAdvert: number;
  loopDetect: 'off' | 'minimal' | 'moderate' | 'strict';
  /** Of each hop in the path of what it sends itself: 1 to 3. */
  pathHashBytes: number;
  /** Whether an ack that goes direct is sent twice: 1, else 0. */
  multiAcks: number;
  /** The regions it passes floods on for. */
  regions: readonly string[];
  /** Whether it passes on floods without a region (`region allowf *`). */
  allowsUnscoped: boolean;
}

export interface NodeSpec {
  /** The public key's first three bytes, in hex: what a path is made of. */
  key: string;
  /** A companion hears and sends, and passes nothing on. */
  kind: 'repeater' | 'companion';
  settings: NodeSettings;
}

/** The repeaters on a path, by the first bytes of their keys. */
export interface Path {
  path: readonly string[];
  /** Of each hop: 1 to 3. */
  hashBytes: number;
}

export interface Packet extends Path {
  /** Stands for the hash of its payload: the same in every copy. */
  id: number;
  /** To a channel, or to one node; `path` is the way there, sent back with an ack or alone. */
  type: 'channel' | 'advert' | 'text' | 'path' | 'ack';
  /** A flood's path is where it has been, a direct packet's where it has yet to go. */
  route: 'flood' | 'direct';
  origin: number;
  /** Null where it is for all. */
  to: number | null;
  /** Of a flood; a direct packet has none (`Mesh::sendDirect`). */
  region: string | null;
  payloadBytes: number;
  /** What a `path` tells. */
  carries: Path | null;
  /** The text that it says has come. */
  acks: number | null;
  /** The one sent ahead of an ack that goes direct, to be sure (`Mesh::createMultiAck`). */
  isExtra: boolean;
  /** Of whoever sends it, for telling what belongs together; not on the air. */
  thread: number;
}

export type LostBecause = 'collision' | 'sending';
export type DroppedBecause =
  'seen' | 'companion' | 'path full' | 'hop limit' | 'region' | 'loop' | 'queue full';

/** What happened, for whoever draws or counts it. `node` and `from` are places in the list. */
export type MeshEvent = { at: number; node: number; packet: Packet } &
  /** A node has something of its own to send. */
  (
    | { kind: 'new' }
    | { kind: 'sent'; until: number }
    | { kind: 'ended' }
    | { kind: 'heard'; from: number; snr: number }
    | { kind: 'lost'; from: number; why: LostBecause }
    /** The copy a node goes by, of those it heard: the first it looks at. */
    | { kind: 'taken'; from: number }
    /** To be passed on, not before `due`. */
    | { kind: 'queued'; due: number }
    | { kind: 'dropped'; why: DroppedBecause }
    /** The sender of a text knows that it has come. */
    | { kind: 'acked'; text: number }
  );

export interface MeshOptions {
  nodes: readonly NodeSpec[];
  /** Two nodes' places in the list, and what is lost between them, dB. Others never meet. */
  losses: readonly (readonly [number, number, number])[];
  radio: Radio;
  seed: number;
  /** How much a link differs from packet to packet, dB (standard deviation). */
  fading?: number;
  onEvent?: (event: MeshEvent) => void;
}

interface Queued {
  packet: Packet;
  /** Who it was heard from; itself, for what it sends. */
  from: number;
  priority: number;
  due: number;
}

interface Transmission {
  from: Node;
  packet: Packet;
  start: number;
  /** SNR at each node it can reach or disturb. */
  snrs: Map<Node, number>;
}

/** What a node's radio is locked on to. */
interface Reception {
  sent: Transmission;
  /** When it locked on. */
  since: number;
  snr: number;
  /** The most the others put on it at once, as power over the noise. */
  disturbance: number;
}

interface Node extends NodeSpec {
  index: number;
  links: { to: Node; snr: number }[];
  inbound: Queued[];
  outbound: Queued[];
  /** The last packets' ids, the oldest overwritten first. */
  seen: number[];
  /** Of a companion: the paths to others it knows, and its texts not acked yet. */
  paths: Map<number, Path>;
  waiting: Set<number>;
  sending: Transmission | null;
  receiving: Reception | null;
  /** When it may send next, and since when it has found the air busy. */
  nextSend: number;
  busySince: number | null;
  /** What is left of the duty cycle, ms, and when that was reckoned. */
  budget: number;
  budgetAt: number;
}

/** `src/Dispatcher.cpp:11-13,63,244`, `src/Dispatcher.h:173`. */
const MOST_RX_DELAY = 32_000;
const LEAST_RX_DELAY = 50;
const BUDGET_RESERVE = 100;
const BUDGET_WINDOW = 3_600_000;
const BUSY_MOST = 4000;
/** `src/MeshCore.h:22-23`. */
const MAX_PATH_BYTES = 64;
const MAX_PACKET_BYTES = 255;
/** `SimpleMeshTables.h:9`. */
const SEEN_MOST = 160;
/** `repeater:864`, `companion_radio/MyMesh.cpp:901`. */
const POOL = { repeater: 32, companion: 16 };
/** Times its own hash may be in the path, by the hash's bytes (`repeater:396-398`). */
const LOOP_MOST = {
  minimal: [0, 4, 2, 1],
  moderate: [0, 2, 1, 1],
  strict: [0, 1, 1, 1],
};
/** Of what a node sends itself: the lower goes first (`Mesh::sendFlood`, `Mesh::sendDirect`). */
const PRIORITY = {
  flood: { channel: 1, text: 1, ack: 1, path: 2, advert: 3 },
  direct: { channel: 0, text: 0, ack: 0, path: 1, advert: 0 },
};
/** Before a companion answers a text, ms (`chat:9`). */
const ACK_DELAY = 200;
/** Before it tells the path back, and again where a flood shows it did not come, ms (`Mesh.cpp:177`, `chat:389`). */
const PATH_DELAY = 500;
const PATH_AGAIN_DELAY = 3000;
/** `createAck` with six bytes (`chat:244`). */
const ACK_BYTES = 6;
/** Between an extra ack and the ack, ms (`chat`, `sendAckTo`, and `Mesh::routeDirectRecvAcks`). */
const EXTRA_AHEAD = 300;
/** Two hashes, a check, and what is encrypted in blocks of 16 (`Mesh::createDatagram`). */
export const encryptedBytes = (bytes: number): number => 4 + 16 * Math.ceil(bytes / 16);

// Of the radio, not the firmware, from "When LoRaWAN Frames Collide" (Rahmadhani and Kuipers, 2018),
// which measured what becomes of two that overlap.
/** A packet survives others this much weaker, dB: 6 is often given, and 1 has been measured. */
const CAPTURE = 3;
/** Symbols of a preamble until a radio is locked on to it, and until the firmware sees it. */
const LOCKED_AFTER = 4;
const NOTICED_AFTER = 8;
/** The last symbols of the preamble that have to be whole, and those of its end and of the header. */
const PREAMBLE_NEEDED = 6;
const SYNC = 4.25;
const HEADER = 8;

const powerOf = (db: number): number => 10 ** (db / 10);

/** Bytes on the air (`Packet::getRawLength`): a region adds its two transport codes. */
export const bytesOf = ({ path, hashBytes, payloadBytes, region }: Packet): number =>
  2 + path.length * hashBytes + payloadBytes + (region === null ? 0 : 4);

/** Before a flood heard with this score is looked at, ms (`repeater:542-545`, `Dispatcher.cpp:240-253`). */
export function rxDelayOf(base: number, score: number, airtime: number): number {
  if (base <= 0) return 0;
  const delay = Math.trunc((base ** (0.85 - score) - 1) * airtime);
  return delay < LEAST_RX_DELAY ? 0 : Math.min(delay, MOST_RX_DELAY);
}

/** What a node knows a packet by. An extra ack is of another type, so it is another packet. */
const seenAs = ({ id, isExtra }: Packet): number => (isExtra ? -id : id);

/** Mulberry32: small, and the same everywhere. */
export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export class Mesh {
  readonly #nodes: Node[];
  readonly #radio: MeshOptions['radio'];
  readonly #random: () => number;
  readonly #fading: number;
  readonly #onEvent: (event: MeshEvent) => void;
  readonly #onAir = new Set<Transmission>();
  /** What is to be done, the next one last. */
  readonly #timers: { at: number; run: () => void }[] = [];
  #now = 0;
  #lastId = 0;

  constructor({ nodes, losses, radio, seed, fading = 2, onEvent = () => undefined }: MeshOptions) {
    this.#radio = radio;
    this.#random = randomFrom(seed);
    this.#fading = fading;
    this.#onEvent = onEvent;
    this.#nodes = nodes.map((spec, index) => ({
      ...spec,
      index,
      links: [],
      inbound: [],
      outbound: [],
      seen: [],
      paths: new Map<number, Path>(),
      waiting: new Set<number>(),
      sending: null,
      receiving: null,
      nextSend: 0,
      busySince: null,
      budget: (BUDGET_WINDOW * spec.settings.dutyCycle) / 100,
      budgetAt: 0,
    }));
    this.#link(losses);
  }

  /** Simulated ms since the start. */
  get now(): number {
    return this.#now;
  }

  /** How much is left of what a node may send, as the duty cycle has it: 1 is all of an hour's. */
  allowanceLeft(index: number): number {
    const { settings, budget, budgetAt } = this.#node(index);
    const share = settings.dutyCycle / 100;
    const now = budget + (this.#now - budgetAt) * share;
    return Math.min(now / (BUDGET_WINDOW * share), 1);
  }

  /** Whether a packet is on the air, or waits somewhere to be looked at or sent. */
  isUnderWay(id: number): boolean {
    const has = ({ packet }: { packet: Packet }): boolean => packet.id === id;
    return (
      [...this.#onAir].some(has) ||
      this.#nodes.some(({ inbound, outbound }) => inbound.some(has) || outbound.some(has))
    );
  }

  /** Who each node reaches when nothing disturbs it, with the SNR it is heard at on average. */
  links(): { from: number; to: number; snr: number }[] {
    const lowest = lowestSnr(this.#radio.spreadingFactor);
    return this.#nodes.flatMap(({ index, links }) =>
      links
        .filter(({ snr }) => snr >= lowest)
        .map(({ to, snr }) => ({ from: index, to: to.index, snr })),
    );
  }

  /** A node sends a flood of its own; its id is given back. */
  flood(
    index: number,
    packet: Pick<Packet, 'type' | 'region' | 'payloadBytes'> & { thread?: number },
  ): number {
    return this.#originate(this.#node(index), packet).id;
  }

  /**
   * A companion sends a text to another: along the path if it knows one, else as a flood
   * (`chat`, `sendMessage`). Given back are its id and how long the firmware has the app wait for
   * its ack, ms (`companion_radio/MyMesh.cpp:888-896`).
   */
  text(
    index: number,
    to: number,
    { region, ...text }: { region: string | null; payloadBytes: number; thread?: number },
  ): { id: number; timeout: number } {
    const node = this.#node(index);
    const path = node.paths.get(to) ?? null;
    const packet = this.#originate(node, { ...text, type: 'text', to, region }, { path });
    node.waiting.add(packet.id);
    const airtime = this.#airtime(bytesOf(packet));
    const timeout = path ? 500 + (airtime * 6 + 250) * (path.path.length + 1) : 500 + 16 * airtime;
    return { id: packet.id, timeout };
  }

  /** The path to another is not used again (`chat`, `resetPathTo`). */
  forgetPath(index: number, to: number): void {
    this.#node(index).paths.delete(to);
  }

  #node(index: number): Node {
    const node = this.#nodes[index];
    if (!node) throw new RangeError(`No node ${String(index)}`);
    return node;
  }

  /** `Mesh::sendDirect` along a path, `Mesh::sendFlood` without. */
  #originate(
    node: Node,
    packet: Pick<Packet, 'type' | 'region' | 'payloadBytes'> &
      Partial<Pick<Packet, 'to' | 'carries' | 'acks' | 'thread'>>,
    { path = null, delay = 0 }: { path?: Path | null; delay?: number } = {},
  ): Packet {
    const route = path ? 'direct' : 'flood';
    const made: Packet = {
      to: null,
      carries: null,
      acks: null,
      isExtra: false,
      thread: 0,
      ...packet,
      ...(path ?? { path: [], hashBytes: node.settings.pathHashBytes }),
      ...(path && { region: null }),
      id: ++this.#lastId,
      origin: node.index,
      route,
    };
    this.#markSeen(node, made);
    this.#onEvent({ kind: 'new', at: this.#now, node: node.index, packet: made });
    if (path && made.type === 'ack') this.#sendAck(node, made, delay);
    else this.#queueOut(node, made, PRIORITY[route][made.type], delay);
    return made;
  }

  /** Lets `ms` pass. */
  advance(ms: number): void {
    const until = this.#now + ms;
    for (let next = this.#timers.at(-1); next && next.at <= until; next = this.#timers.at(-1)) {
      this.#timers.pop();
      this.#now = next.at;
      next.run();
    }
    this.#now = until;
  }

  #link(losses: MeshOptions['losses']): void {
    const { bandwidth, spreadingFactor } = this.#radio;
    const least = lowestSnr(spreadingFactor) - DISTURBS;
    for (const [i, j, loss] of losses) {
      const a = this.#nodes[i];
      const b = this.#nodes[j];
      if (!a || !b) throw new RangeError(`No nodes ${String(i)} and ${String(j)}`);
      const there = snrOf(a.settings.power, loss, bandwidth);
      const back = snrOf(b.settings.power, loss, bandwidth);
      if (there >= least) a.links.push({ to: b, snr: there });
      if (back >= least) b.links.push({ to: a, snr: back });
    }
  }

  /** Box and Muller's normal numbers. */
  #normal(): number {
    return Math.sqrt(-2 * Math.log(1 - this.#random())) * Math.cos(2 * Math.PI * this.#random());
  }

  /** From `low` to below `high`, whole (`RNG::nextInt`). */
  #whole(low: number, high: number): number {
    return low + Math.floor(this.#random() * (high - low));
  }

  #at(at: number, run: () => void): void {
    let low = 0;
    let high = this.#timers.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((this.#timers[middle]?.at ?? 0) > at) low = middle + 1;
      else high = middle;
    }
    this.#timers.splice(low, 0, { at, run });
  }

  /** Whole ms, as the firmware reckons it (`RadioLibWrappers.cpp:162-164`). */
  #airtime(bytes: number): number {
    return Math.trunc(airtimeOf(bytes, this.#radio));
  }

  #markSeen(node: Node, packet: Packet): void {
    node.seen.push(seenAs(packet));
    if (node.seen.length > SEEN_MOST) node.seen.shift();
  }

  // The node: `Dispatcher::loop`, run when something is due rather than all the time.

  #loop(node: Node): void {
    if (node.sending) return;
    for (let i = this.#nextOf(node.inbound); i >= 0; i = this.#nextOf(node.inbound)) {
      const [due] = node.inbound.splice(i, 1);
      if (due) this.#process(node, due.packet, due.from);
    }
    this.#trySend(node);
  }

  /** Of those due, the first with the lowest priority number (`PacketQueue::get`), or −1. */
  #nextOf(queue: readonly Queued[]): number {
    let best = -1;
    let lowest = Infinity;
    queue.forEach(({ priority, due }, i) => {
      if (due > this.#now || priority >= lowest) return;
      lowest = priority;
      best = i;
    });
    return best;
  }

  /** `Dispatcher::checkRecv`. */
  #receive(node: Node, packet: Packet, from: number, snr: number): void {
    if (node.inbound.length + node.outbound.length >= POOL[node.kind]) {
      this.#drop(node, packet, 'queue full');
      return;
    }
    // Only a flood waits (`Dispatcher.cpp:240`).
    if (packet.route === 'direct') {
      this.#processDirect(node, packet, from);
      return;
    }
    const bytes = bytesOf(packet);
    const score = scoreOf(snr, this.#radio.spreadingFactor, bytes);
    const delay = rxDelayOf(node.settings.rxDelay, score, this.#airtime(bytes));
    if (delay === 0) {
      this.#process(node, packet, from);
      return;
    }
    const due = this.#now + delay;
    node.inbound.push({ packet, from, priority: 0, due });
    this.#at(due, () => {
      this.#loop(node);
    });
  }

  /** `Mesh::onRecvPacket` and `Mesh::routeRecvPacket`, for a flood. */
  #process(node: Node, packet: Packet, from: number): void {
    if (node.seen.includes(seenAs(packet))) {
      this.#drop(node, packet, 'seen');
      return;
    }
    // Also where it is then not passed on: a later copy is never looked at.
    this.#markSeen(node, packet);
    this.#onEvent({ kind: 'taken', at: this.#now, node: node.index, packet, from });
    // What is for it goes no further.
    if (packet.to === node.index) {
      this.#arrive(node, packet);
      return;
    }
    const why = this.#whyNotForward(node, packet);
    if (why) {
      this.#drop(node, packet, why);
      return;
    }
    const passed = { ...packet, path: [...packet.path, this.#hashOf(node, packet)] };
    // Without the transport codes, as the firmware reckons it (`repeater:547-550`).
    const airtime = this.#airtime(bytesOf({ ...passed, region: null }));
    const delay = this.#whole(0, 5 * Math.trunc(airtime * node.settings.txDelay) + 1);
    this.#onEvent({
      kind: 'queued',
      at: this.#now,
      node: node.index,
      packet: passed,
      due: this.#now + delay,
    });
    this.#queueOut(node, passed, passed.path.length, delay);
  }

  /** `Mesh::onRecvPacket` for a direct packet: only the next on its path passes it on. */
  #processDirect(node: Node, packet: Packet, from: number): void {
    const { path, to, type, acks } = packet;
    const isLast = path.length === 0;
    // An ack overheard on its way is taken as it is, but not an extra one.
    if (!isLast && type === 'ack' && !packet.isExtra && to === node.index)
      this.#acked(node, packet, acks);
    const isNext = path[0] === this.#hashOf(node, packet) && node.kind === 'repeater';
    if ((!isLast && !isNext) || node.seen.includes(seenAs(packet))) return;
    this.#markSeen(node, packet);
    if (isLast && to !== node.index) return;
    this.#onEvent({ kind: 'taken', at: this.#now, node: node.index, packet, from });
    if (isLast) {
      this.#arrive(node, packet);
      return;
    }
    const airtime = this.#airtime(bytesOf(packet));
    const delay =
      this.#whole(0, 5 * Math.trunc(airtime * node.settings.directTxDelay) + 1) +
      (packet.isExtra ? 2 * EXTRA_AHEAD : 0);
    // An extra ack goes on as an ack, later, as the ack itself is to come (`forwardMultipartDirect`).
    const passed = packet.isExtra
      ? {
          ...packet,
          isExtra: false,
          payloadBytes: packet.payloadBytes - 1,
          path: path.slice(1),
        }
      : { ...packet, path: path.slice(1) };
    this.#onEvent({
      kind: 'queued',
      at: this.#now,
      node: node.index,
      packet: passed,
      due: this.#now + delay,
    });
    if (type === 'ack') this.#sendAck(node, passed, delay);
    else this.#queueOut(node, passed, 0, delay);
  }

  /** An ack along a path, with the extra one ahead of it where the node sends that. */
  #sendAck(node: Node, ack: Packet, delay: number): void {
    if (node.settings.multiAcks > 0) {
      // A byte more says what it is.
      const extra = { ...ack, isExtra: true, payloadBytes: ack.payloadBytes + 1 };
      this.#markSeen(node, extra);
      this.#queueOut(node, extra, 0, delay);
      delay += EXTRA_AHEAD;
    }
    this.#queueOut(node, ack, 0, delay);
  }

  /** What a companion does with what is for it (`chat:222-251,340-390`). */
  #arrive(node: Node, packet: Packet): void {
    const { type, route, origin, region, path, hashBytes, thread } = packet;
    const back = { to: origin, region, thread };
    // The path a flood came by, which is the other's path here.
    const came = { path, hashBytes };
    const tell = (acks: number | null, along: Path | null, delay: number): void => {
      // The path and its length, then the ack or four bytes of chance, each with its type.
      const bytes = 1 + path.length * hashBytes + 1 + (acks === null ? 4 : ACK_BYTES);
      this.#originate(
        node,
        { ...back, type: 'path', payloadBytes: encryptedBytes(bytes), carries: came, acks },
        { path: along, delay },
      );
    };
    if (type === 'text' && route === 'flood') tell(packet.id, null, ACK_DELAY);
    else if (type === 'text') {
      this.#originate(
        node,
        { ...back, type: 'ack', payloadBytes: ACK_BYTES, acks: packet.id },
        { path: node.paths.get(origin) ?? null, delay: ACK_DELAY },
      );
    } else if (type === 'path' && packet.carries) {
      node.paths.set(origin, packet.carries);
      this.#acked(node, packet, packet.acks);
      if (route === 'flood') tell(null, packet.carries, PATH_DELAY);
    } else if (type === 'ack') {
      const known = node.paths.get(origin);
      // Still by flood, so the other may not have the path.
      if (this.#acked(node, packet, packet.acks) && route === 'flood' && known)
        tell(null, known, PATH_AGAIN_DELAY);
    }
  }

  /** Whether it waited for this one. */
  #acked(node: Node, packet: Packet, text: number | null): boolean {
    if (text === null || !node.waiting.delete(text)) return false;
    this.#onEvent({ kind: 'acked', at: this.#now, node: node.index, packet, text });
    return true;
  }

  #hashOf(node: Node, { hashBytes }: Packet): string {
    return node.key.slice(0, 2 * hashBytes);
  }

  /** `MyMesh::allowPacketForward` (`repeater:434-458`), in its order. */
  #whyNotForward(node: Node, packet: Packet): DroppedBecause | null {
    const { settings } = node;
    const { path, hashBytes, region, type } = packet;
    const hops = path.length;
    if ((hops + 1) * hashBytes > MAX_PATH_BYTES) return 'path full';
    if (node.kind === 'companion') return 'companion';
    if (
      hops >= settings.floodMax ||
      (region === null && hops >= settings.floodMaxUnscoped) ||
      (type === 'advert' && hops >= settings.floodMaxAdvert)
    )
      return 'hop limit';
    if (region === null ? !settings.allowsUnscoped : !settings.regions.includes(region))
      return 'region';
    if (settings.loopDetect !== 'off') {
      const own = this.#hashOf(node, packet);
      const times = path.filter((hash) => hash === own).length;
      if (times >= (LOOP_MOST[settings.loopDetect][hashBytes] ?? 0)) return 'loop';
    }
    return null;
  }

  #drop(node: Node, packet: Packet, why: DroppedBecause): void {
    this.#onEvent({ kind: 'dropped', at: this.#now, node: node.index, packet, why });
  }

  #queueOut(node: Node, packet: Packet, priority: number, delay: number): void {
    const due = this.#now + delay;
    node.outbound.push({ packet, from: node.index, priority, due });
    this.#at(due, () => {
      this.#loop(node);
    });
  }

  /** `Dispatcher::checkSend`. */
  #trySend(node: Node): void {
    if (this.#nextOf(node.outbound) < 0) return;
    this.#refill(node);
    const needed = this.#airtime(MAX_PACKET_BYTES) / 2;
    if (node.budget < needed) {
      this.#sendAfter(node, this.#refillTime(node, needed));
      return;
    }
    if (this.#now < node.nextSend) return;
    if (this.#noticesOther(node)) {
      node.busySince ??= this.#now;
      if (this.#now - node.busySince <= BUSY_MOST) {
        this.#sendAfter(node, this.#whole(1, 4) * 120); // `Mesh::getCADFailRetryDelay`
        return;
      }
    }
    node.busySince = null;
    const [next] = node.outbound.splice(this.#nextOf(node.outbound), 1);
    if (next) this.#send(node, next.packet);
  }

  #sendAfter(node: Node, delay: number): void {
    node.nextSend = this.#now + delay;
    this.#at(node.nextSend, () => {
      this.#loop(node);
    });
  }

  /** `Dispatcher::updateTxBudget`. */
  #refill(node: Node): void {
    const share = node.settings.dutyCycle / 100;
    node.budget = Math.min(
      node.budget + (this.#now - node.budgetAt) * share,
      BUDGET_WINDOW * share,
    );
    node.budgetAt = this.#now;
  }

  #refillTime(node: Node, needed: number): number {
    return Math.ceil(((needed - node.budget) * 100) / node.settings.dutyCycle);
  }

  // The air.

  #symbols(count: number): number {
    return (count * 2 ** this.#radio.spreadingFactor) / this.#radio.bandwidth;
  }

  /** From when on a packet has to be whole: the end of its preamble. */
  #neededFrom({ start }: Transmission): number {
    return start + this.#symbols(preambleOf(this.#radio) - PREAMBLE_NEEDED);
  }

  /** Whether its radio has noticed that someone sends: not in the first moment. */
  #noticesOther({ receiving }: Node): boolean {
    return receiving !== null && this.#now - receiving.since >= this.#symbols(NOTICED_AFTER);
  }

  #send(node: Node, packet: Packet): void {
    // One that has only begun is told of as lost when it is needed whole.
    if (node.receiving && this.#now >= this.#neededFrom(node.receiving.sent))
      this.#lose(node, node.receiving.sent, 'sending');
    node.receiving = null;
    const snrs = new Map(
      node.links.map(({ to, snr }) => [to, snr + this.#normal() * this.#fading]),
    );
    const sent: Transmission = { from: node, packet, start: this.#now, snrs };
    node.sending = sent;
    this.#onAir.add(sent);
    const until = this.#now + airtimeOf(bytesOf(packet), this.#radio);
    this.#onEvent({ kind: 'sent', at: this.#now, node: node.index, packet, until });
    for (const to of snrs.keys()) {
      this.#lockOn(to);
      this.#disturb(to);
    }
    this.#at(this.#neededFrom(sent), () => {
      this.#need(sent);
    });
    const header = preambleOf(this.#radio) + SYNC + HEADER;
    this.#at(sent.start + this.#symbols(header), () => {
      this.#checkHeader(sent);
    });
    this.#at(until, () => {
      this.#end(sent);
    });
  }

  /**
   * A radio that is free locks on to the strongest whose preamble is still under way, and one that
   * has only just locked on changes to a stronger.
   */
  #lockOn(node: Node): void {
    const { receiving } = node;
    if (node.sending) return;
    if (receiving && this.#now - receiving.since >= this.#symbols(LOCKED_AFTER)) return;
    let best = receiving;
    for (const sent of this.#onAir) {
      const snr = sent.snrs.get(node) ?? -Infinity;
      if (snr < lowestSnr(this.#radio.spreadingFactor) || this.#now >= this.#neededFrom(sent))
        continue;
      if (!best || snr > best.snr) best = { sent, since: this.#now, snr, disturbance: 0 };
    }
    node.receiving = best;
  }

  /** What the others put on a packet that is received, from when it has to be whole. */
  #disturb(node: Node): void {
    const { receiving } = node;
    if (!receiving || this.#now < this.#neededFrom(receiving.sent)) return;
    let disturbance = 0;
    for (const other of this.#onAir) {
      const heard = other === receiving.sent ? undefined : other.snrs.get(node);
      if (heard !== undefined) disturbance += powerOf(heard);
    }
    receiving.disturbance = Math.max(receiving.disturbance, disturbance);
  }

  /** Now it has to be whole: whoever is not locked on to it has missed it. */
  #need(sent: Transmission): void {
    for (const [node, snr] of sent.snrs) {
      if (node.receiving?.sent === sent) this.#disturb(node);
      else if (snr >= lowestSnr(this.#radio.spreadingFactor))
        this.#lose(node, sent, node.sending ? 'sending' : 'collision');
    }
  }

  static #isBroken({ snr, disturbance }: Reception): boolean {
    return powerOf(snr - CAPTURE) < disturbance;
  }

  /** A header that does not add up is let go, and the radio is free for what drowned it. */
  #checkHeader(sent: Transmission): void {
    for (const node of sent.snrs.keys()) {
      const { receiving } = node;
      if (receiving?.sent !== sent || !Mesh.#isBroken(receiving)) continue;
      node.receiving = null;
      this.#lose(node, sent, 'collision');
      this.#lockOn(node);
    }
  }

  #end(sent: Transmission): void {
    const { from, packet, start, snrs } = sent;
    this.#onAir.delete(sent);
    from.sending = null;
    this.#lockOn(from);
    this.#onEvent({ kind: 'ended', at: this.#now, node: from.index, packet });
    this.#refill(from);
    from.budget = Math.max(0, from.budget - (this.#now - start));
    from.nextSend =
      this.#now + (from.budget < BUDGET_RESERVE ? this.#refillTime(from, BUDGET_RESERVE) : 0);
    for (const node of snrs.keys()) {
      const { receiving } = node;
      if (receiving?.sent !== sent) continue;
      node.receiving = null;
      this.#lockOn(node);
      if (Mesh.#isBroken(receiving)) {
        this.#lose(node, sent, 'collision');
        continue;
      }
      const { snr } = receiving;
      this.#onEvent({
        kind: 'heard',
        at: this.#now,
        node: node.index,
        from: from.index,
        packet,
        snr,
      });
      this.#receive(node, packet, from.index, snr);
    }
    this.#loop(from);
  }

  #lose(node: Node, { from, packet }: Transmission, why: LostBecause): void {
    this.#onEvent({
      kind: 'lost',
      at: this.#now,
      node: node.index,
      from: from.index,
      packet,
      why,
    });
  }
}
