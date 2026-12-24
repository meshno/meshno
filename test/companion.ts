// A companion and the repeater it reaches, as `examples/companion_radio/MyMesh.cpp` answers its
// frames and `examples/simple_repeater/MyMesh.cpp` answers a login and a command at
// `repeater-v1.18.0`. Unproven: made from the source, not from a radio.
import type { Link } from '../src/app/companion';
import type { Clock } from '../src/app/usb';
import { airtimeOf, radioOf } from '../src/domain/timing';
import { SimulatedRepeater } from './firmware';

const utf8 = (text: string): number[] => [...new TextEncoder().encode(text)];
const u32 = (n: number): number[] => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, n >>> 24];
const bytesOfHex = (hex: string): number[] =>
  Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(2 * i, 2 * i + 2), 16));
const padded = (bytes: number[], length: number): number[] =>
  [...bytes, ...Array<number>(length).fill(0)].slice(0, length);

export const KEY = `5003${'f1'.repeat(30)}`;

export interface CompanionOptions {
  version?: string;
  name?: string;
  /** Its own position, from its prefs; none by default (MAP-49). */
  companionAt?: { lat: number; lon: number };
  /** Other repeaters it knows, each in direct range, after the one the page reaches. */
  others?: { key: string; name: string; at: { lat: number; lon: number } | null }[];
  /** Its clock, s; a time set behind it is refused (`MyMesh.cpp:1287-1296`). */
  clockSeconds?: number;
  millivolts?: number;
  /** The repeater's name, position and the path to it: the hashes, nearest first; null is unknown. */
  repeaterName?: string;
  at?: { lat: number; lon: number } | null;
  path?: number[] | null;
  /** The path a flood finds, as the repeater's answer comes back along it. */
  foundPath?: number[];
  /** Of each hash, bytes (`Packet.h:79-80`). */
  hashBytes?: number;
  adminPassword?: string;
  guestPassword?: string;
  /** In its access list: a blank password logs in as admin (`simple_repeater/MyMesh.cpp:92-99`). */
  knowsCompanion?: boolean;
  /** Out of reach direct along its path, or by flood as well; or a clock behind the repeater's (MESH-37). */
  isOutOfReachDirect?: boolean;
  isOutOfReach?: boolean;
  /** What the companion estimates for a request, ms. */
  expected?: number;
  /** Whether the reply to the n-th sending (from 0) of a command is lost, after it ran; MESH-51, MESH-57. */
  drops?: (command: string, sending: number) => boolean;
  /** Seconds since the repeater started. */
  upSeconds?: number;
  /** Its noise floor, dBm, the seconds it sent, and the floods it heard and heard twice. */
  health?: {
    noiseFloor: number;
    sentSeconds: number;
    floodsHeard: number;
    floodDuplicates: number;
  };
  repeater?: ConstructorParameters<typeof SimulatedRepeater>[1];
  /** Whether the companion refuses to send a command, its queue full (`MyMesh.cpp:1132-1160`). */
  refuses?: (command: string) => boolean;
  /** How long a restart keeps it away, ms; a first start can take minutes (MESH-122). */
  restartMs?: number;
  /**
   * As over the air, by a clock that runs (`?simulate`): the companion answers after a Bluetooth
   * moment, the repeater after the airtime there and back, and `loss` of the requests or their
   * answers are lost. Without it, everything is answered at once.
   */
  air?: { loss: number; random: () => number };
  /** The neighbours it holds, newest first or not (`simple_repeater/MyMesh.cpp:276-370`). */
  neighbours?: SimulatedNeighbour[];
  /** Those that answer a `discover.neighbors`, heard then (`simple_repeater/MyMesh.cpp:836-858`). */
  discovers?: SimulatedNeighbour[];
  /** Before a page is answered, from its offset and sending; `empty` answers the total, no entries. */
  onPage?: (offset: number, sending: number) => 'empty' | undefined;
}

/** A Bluetooth notification after a write, ms. */
const NOTIFY_MS = 30;
/** The repeater reading and answering a command, ms. */
const RUN_MS = 50;

/** As the repeater's radio is set, else the Norwegian one. */
const airtimeOn = (bytes: number, radio: string): number =>
  airtimeOf(bytes, radioOf(radio) ?? { bandwidth: 62.5, spreadingFactor: 8, codingRate: 8 });

/** A neighbour as the repeater holds it: its key, how long ago it was heard, s, and its SNR, dB. */
export interface SimulatedNeighbour {
  key: string;
  heardAgo: number;
  snr: number;
}

/** As a companion answers over Bluetooth: each frame at once, before the write ends, or as over the air. */
export class SimulatedCompanion {
  readonly repeater: SimulatedRepeater;
  /** The commands the repeater received, as sent, tags included. */
  readonly sent: string[] = [];
  /** The codes of the frames the page wrote, in order. */
  readonly written: number[] = [];
  path: number[] | null;
  clockSeconds: number;
  /** As the companion knows it, from its last advert (MESH-60, MESH-131). */
  repeaterName: string;
  at: { lat: number; lon: number } | null;
  adminPassword: string;
  readonly #clock: Clock;
  /** Away after `reboot` until then, ms. */
  #awayUntil = -1;
  readonly #options: CompanionOptions;
  #heard: ((frame: Uint8Array | null) => void) | null = null;
  #isLost = false;
  readonly #pending: Uint8Array[] = [];
  #isBusy = false;
  readonly #queue: number[][] = [];
  readonly #sendings = new Map<string, number>();
  /** Each request's tag, as `getCurrentTimeUnique` makes them differ. */
  #tag = 1000;
  /** By the repeater's clock, s. */
  #neighbours: { key: string; heardAt: number; snr: number }[];

  constructor(clock: Clock, options: CompanionOptions = {}) {
    this.#options = options;
    this.repeater = new SimulatedRepeater(clock, options.repeater);
    this.path = options.path === undefined ? [] : options.path;
    this.clockSeconds = options.clockSeconds ?? 0;
    this.#clock = clock;
    this.repeaterName = options.repeaterName ?? 'NO-5003 Fløyen';
    this.at = options.at === undefined ? { lat: 60.3975, lon: 5.3245 } : options.at;
    this.adminPassword = options.adminPassword ?? 'password';
    this.#neighbours = (options.neighbours ?? []).map(({ key, heardAgo, snr }) => ({
      key,
      heardAt: this.#seconds() - heardAgo,
      snr,
    }));
  }

  /** `RepeaterStats` as the repeater sends it (`simple_repeater/MyMesh.h:44-60`). */
  #stats(): number[] {
    const o = this.#options;
    const h = o.health ?? {
      noiseFloor: -112,
      sentSeconds: 40,
      floodsHeard: 220,
      floodDuplicates: 60,
    };
    const u16 = (n: number): number[] => [n & 0xff, (n >> 8) & 0xff];
    return [
      ...u16(o.millivolts ?? 3920),
      ...u16(0),
      ...u16(h.noiseFloor),
      ...u16(-70),
      ...u32(h.floodsHeard + 80),
      ...u32(150),
      ...u32(h.sentSeconds),
      ...u32(o.upSeconds ?? 3600),
      ...u32(120),
      ...u32(30),
      ...u32(h.floodsHeard),
      ...u32(80),
      ...u16(0),
      ...u16(-40),
      ...u16(2),
      ...u16(h.floodDuplicates),
      ...u32(200),
      ...u32(1),
    ];
  }

  /** The repeater's clock, s. */
  #seconds(): number {
    return Math.floor(this.#clock.now() / 1000);
  }

  /** A neighbour heard now, as from an advert without hops (`simple_repeater/MyMesh.cpp:655-658`). */
  hear({ key, snr }: SimulatedNeighbour): void {
    this.#neighbours = [
      ...this.#neighbours.filter((one) => one.key !== key),
      { key, heardAt: this.#seconds(), snr },
    ];
  }

  /** Its table, newest first, as a page answers it. */
  get neighbours(): SimulatedNeighbour[] {
    return [...this.#neighbours]
      .sort((a, b) => b.heardAt - a.heardAt)
      .map(({ key, heardAt, snr }) => ({ key, heardAgo: this.#seconds() - heardAt, snr }));
  }

  readonly link: Link = {
    write: (frame) => {
      if (this.#isLost) return Promise.reject(new Error('lost'));
      this.#pending.push(frame);
      if (!this.#isBusy) {
        this.#isBusy = true;
        for (let next; (next = this.#pending.shift());) this.#read(next);
        this.#isBusy = false;
      }
      return Promise.resolve();
    },
    listen: (heard) => {
      this.#heard = heard;
    },
  };

  lose(): void {
    this.#isLost = true;
    this.#heard?.(null);
  }

  /** A message from someone else reaches the companion (MESH-15). */
  receive(text: string): void {
    this.#message(0, 0, bytesOfHex('cafe0000beef'), text);
  }

  /** On a channel, its text with the sender's name before it (`MyMesh.cpp:558-589`). */
  receiveOnChannel(index: number, text: string): void {
    this.#after(NOTIFY_MS, () => {
      this.#queue.push([17, 0, 0, 0, index, 0xff, 0, ...u32(0), ...utf8(text)]);
      this.#say([0x83], 0);
    });
  }

  /** A message that came before the page connected: queued, and its push heard by no one. */
  receiveEarlier(text: string): void {
    this.#queue.push([
      16,
      0,
      0,
      0,
      ...bytesOfHex('cafe0000beef'),
      0xff,
      0,
      ...u32(0),
      ...utf8(text),
    ]);
  }

  /** A frame from the companion, after `ms` when over the air. */
  #say(bytes: number[], ms = NOTIFY_MS): void {
    this.#after(ms, () => {
      if (!this.#isLost) this.#heard?.(Uint8Array.from(bytes));
    });
  }

  #after(ms: number, then: () => void): void {
    if (this.#options.air) void this.#clock.wait(ms).then(then);
    else then();
  }

  /** A packet lost on the air, in one direction. */
  #isLostOnAir(): boolean {
    const { air } = this.#options;
    return air ? air.random() < air.loss : false;
  }

  #radio(): string {
    return (this.repeater.reply('get radio') ?? '').replace(/^> /, '');
  }

  /**
   * Bytes of a packet with `plain` bytes encrypted (`Packet.h`, `Utils::encryptThenMAC`): header,
   * path length, path, two hashes, the MAC, the cipher in 16-byte blocks, and `extra`.
   */
  #packetOf(plain: number, extra = 0): number {
    const path = (this.path?.length ?? 0) * (this.#options.hashBytes ?? 1);
    return 2 + path + 2 + 2 + Math.ceil(plain / 16) * 16 + extra;
  }

  /**
   * There and back, ms: on each hop the airtime, and at each repeater between a random wait before
   * it passes the packet on (`Mesh.cpp:17-24`); the answer to a flood comes back along its path.
   */
  #roundTrip(out: number, back: number): number {
    const { air } = this.#options;
    if (!air) return 0;
    const radio = this.#radio();
    const hops = (this.path ?? this.#options.foundPath ?? []).length + 1;
    const leg = (bytes: number): number => {
      const each = airtimeOn(bytes, radio);
      return Array.from(
        { length: hops },
        (_, i) => each + (i > 0 ? air.random() * each : 0),
      ).reduce((sum, ms) => sum + ms, 0);
    };
    return NOTIFY_MS + leg(out) + RUN_MS + leg(back);
  }

  #read(frame: Uint8Array): void {
    const o = this.#options;
    const [code = -1] = frame;
    this.written.push(code);
    const key = [...frame.subarray(1, 33)];
    const isOurs = key.length === 32 && key.every((byte, i) => byte === bytesOfHex(KEY)[i]);
    switch (code) {
      case 22: {
        this.#say([
          13,
          14,
          175,
          40,
          ...u32(0),
          ...padded(utf8('15 Oct 2026'), 12),
          ...padded(utf8('Heltec V3'), 40),
          ...padded(utf8(o.version ?? 'v1.18.0'), 20),
          0,
          0,
        ]);
        return;
      }
      case 1: {
        const at = o.companionAt;
        const degrees = (value: number | undefined): number[] =>
          u32(Math.round((value ?? 0) * 1e6) >>> 0);
        this.#say([
          5,
          1,
          22,
          22,
          ...Array<number>(32).fill(0),
          ...degrees(at?.lat),
          ...degrees(at?.lon),
          ...Array<number>(14).fill(0),
          ...utf8(o.name ?? 'Pocket'),
        ]);
        return;
      }
      case 6: {
        const seconds = new DataView(frame.buffer, frame.byteOffset).getUint32(1, true);
        if (seconds < this.clockSeconds) {
          this.#say([1, 6]);
          return;
        }
        this.clockSeconds = seconds;
        this.#say([0]);
        return;
      }
      case 20: {
        this.#say([12, ...u32(o.millivolts ?? 3920).slice(0, 2), ...u32(0), ...u32(0)]);
        return;
      }
      case 4:
        this.#say([2, ...u32(1 + (o.others?.length ?? 0))]);
        this.#say(this.#contact());
        for (const { key, name, at } of o.others ?? []) this.#say(this.#contact(key, name, at, []));
        {
          this.#say([4, ...u32(0)]);
          return;
        }
      case 13:
        if (!isOurs) {
          this.#say([1, 2]);
          return;
        }
        this.path = null;
        {
          this.#say([0]);
          return;
        }
      case 26: {
        this.#login(isOurs, new TextDecoder().decode(frame.subarray(33)));
        return;
      }
      case 2: {
        this.#command(new TextDecoder().decode(frame.subarray(13)));
        return;
      }
      case 27:
        this.#sent(this.#packetOf(9));
        if (this.#reaches() && !this.#isLostOnAir() && !this.#isLostOnAir()) {
          const stats = this.#stats();
          this.#say(
            [0x87, 0, ...bytesOfHex(KEY).slice(0, 6), ...stats],
            this.#roundTrip(this.#packetOf(9), this.#packetOf(4 + stats.length)),
          );
        }
        return;
      case 50: {
        this.#binary(isOurs, frame.subarray(33));
        return;
      }
      case 10: {
        this.#say(this.#queue.shift() ?? [10]);
        return;
      }
    }
  }

  /**
   * A request of `bytes` leaves: along the path if there is one, else as a flood
   * (`BaseChatMesh.cpp:478-488`); over the air, with the companion's own estimate (`MyMesh.cpp:888-896`).
   */
  #sent(bytes: number): number {
    const t = airtimeOn(bytes, this.#radio());
    const estimate = this.path ? 500 + (6 * t + 250) * (this.path.length + 1) : 500 + 16 * t;
    const expected = this.#options.expected ?? (this.#options.air ? Math.round(estimate) : 1000);
    const tag = ++this.#tag;
    this.#say([6, this.path ? 0 : 1, ...u32(tag), ...u32(expected)]);
    return tag;
  }

  /** A page of its neighbours, newest first, ten fitting in 130 bytes (`simple_repeater/MyMesh.cpp:276-370`). */
  #binary(isOurs: boolean, request: Uint8Array): void {
    if (!isOurs) {
      this.#say([1, 2]);
      return;
    }
    const [type, version, count = 0, low = 0, high = 0, , keyBytes = 8] = request;
    const out = this.#packetOf(4 + request.length);
    const tag = this.#sent(out);
    const offset = low | (high << 8);
    const asked = `neighbours ${String(offset)}`;
    const sending = this.#sendings.get(asked) ?? 0;
    this.#sendings.set(asked, sending + 1);
    if (!this.#reaches() || this.#isLostOnAir()) return;
    if (type !== 6 || version !== 0) return;
    if (this.#options.drops?.(asked, sending) || this.#isLostOnAir()) return;
    const isEmpty = this.#options.onPage?.(offset, sending) === 'empty';
    const all = this.neighbours;
    const fit = Math.floor(130 / (keyBytes + 5));
    const page = isEmpty ? [] : all.slice(offset, offset + Math.min(count, fit));
    const entries = page.flatMap(({ key, heardAgo, snr }) => [
      ...padded(bytesOfHex(key), keyBytes),
      ...u32(heardAgo),
      Math.round(snr * 4) & 0xff,
    ]);
    const data = [
      all.length & 0xff,
      all.length >> 8,
      page.length & 0xff,
      page.length >> 8,
      ...entries,
    ];
    this.#say(
      [0x8c, 0, ...u32(tag), ...data],
      this.#roundTrip(out, this.#packetOf(4 + data.length)),
    );
  }

  /** `discover.neighbors`: those that hear it answer within the silence, and are held (`simple_repeater/MyMesh.cpp:820-858`). */
  #discover(): void {
    for (const { key, snr } of this.#options.discovers ?? []) {
      const ms = this.#options.air ? this.#options.air.random() * 10_000 : 0;
      this.#after(ms, () => {
        this.hear({ key, heardAgo: 0, snr });
      });
    }
  }

  #reaches(): boolean {
    const o = this.#options;
    if (o.isOutOfReach || this.#clock.now() < this.#awayUntil) return false;
    if (this.path && o.isOutOfReachDirect) return false;
    return true;
  }

  /** `handleLoginReq`, `simple_repeater/MyMesh.cpp:90-143`; no answer to a wrong password. */
  #login(isOurs: boolean, password: string): void {
    const o = this.#options;
    if (!isOurs) {
      this.#say([1, 2]);
      return;
    }
    const isFlood = this.path === null;
    // An ephemeral public key, then the timestamp and the password encrypted (`BaseChatMesh.cpp`).
    const out = this.#packetOf(4 + utf8(password).length, 32);
    this.#sent(out);
    if (!this.#reaches() || this.#isLostOnAir()) return;
    const isAdmin = (password === '' && o.knowsCompanion) || password === this.adminPassword;
    const isGuest = !isAdmin && password === (o.guestPassword ?? 'guest');
    if (isFlood) this.#passedOn(7, this.#roundTrip(out, out) / 2);
    if (!isAdmin && !isGuest) return;
    // The answer to a flood comes back along the path it found (`chat:353-357`).
    if (this.#isLostOnAir()) return;
    const ms = this.#roundTrip(out, this.#packetOf(13));
    this.#say([0x85, isAdmin ? 1 : 0, ...bytesOfHex(KEY).slice(0, 6), ...u32(1), 3, 1], ms);
    if (isFlood) this.#found(ms);
  }

  /** The repeater runs it, and reflects a tag (`simple_repeater/MyMesh.cpp:1234-1238`). */
  #command(text: string): void {
    if (this.#options.refuses?.(text)) {
      this.#say([1, 3]);
      return;
    }
    this.sent.push(text);
    const out = this.#packetOf(5 + utf8(text).length);
    this.#sent(out);
    const tagged = text.length > 4 && text[2] === '|';
    const command = tagged ? text.slice(3) : text;
    const sending = this.#sendings.get(command) ?? 0;
    this.#sendings.set(command, sending + 1);
    if (!this.#reaches() || this.#isLostOnAir()) return;
    if (this.path === null) this.#passedOn(2, this.#roundTrip(out, out) / 2);
    const reply =
      command === 'discover.neighbors' ? 'OK - Discover sent' : this.repeater.reply(command);
    if (command === 'discover.neighbors') this.#discover();
    if (command === 'reboot')
      this.#awayUntil = this.#clock.now() + (this.#options.restartMs ?? 25_000);
    if (reply?.startsWith('password now: ')) this.adminPassword = reply.slice(14);
    // Its advert reaches the companion, which keeps the name and position (`chat:191-196`).
    if (command === 'advert') this.#advertised();
    if (reply === null || this.#options.drops?.(command, sending) || this.#isLostOnAir()) return;
    const answer = (tagged ? text.slice(0, 3) : '') + reply;
    const ms = this.#roundTrip(out, this.#packetOf(5 + utf8(answer).length));
    const isFlood = this.path === null;
    const hops = isFlood ? (this.#options.foundPath ?? []).length : null;
    this.#message(1, -10, bytesOfHex(KEY).slice(0, 6), answer, ms, hops);
    if (isFlood) this.#found(ms);
  }

  /**
   * Queued, with a push that it waits (`MyMesh.cpp:440-475`); after `ms` when over the air. `hops`
   * is how many a flood came over, else it came along a path.
   */
  #message(
    type: number,
    snr: number,
    from: number[],
    text: string,
    ms = NOTIFY_MS,
    hops: number | null = null,
  ): void {
    this.#after(ms, () => {
      const path = hops === null ? 0xff : hops;
      this.#queue.push([16, (snr * 4) & 0xff, 0, 0, ...from, path, type, ...u32(0), ...utf8(text)]);
      this.#say([0x83], 0);
    });
  }

  /**
   * The answer to a flood comes back along the path it found, which the companion keeps and tells
   * (`chat:353-357`, `MyMesh.cpp:409-412`).
   */
  #found(ms: number): void {
    this.path = this.#options.foundPath ?? [];
    this.#say([0x81, ...bytesOfHex(KEY)], ms);
  }

  /**
   * Our flood heard as each repeater on the way passes it on, its hash added to the path, and a
   * stranger's packet with it (`MyMesh.cpp:291-302`, `Dispatcher.cpp:199`). `type` is a login's
   * (7), which carries our whole key, or a message's (2), which carries its hash.
   */
  #passedOn(type: number, ms: number): void {
    const hops = this.#options.foundPath ?? [];
    const ours = type === 7 ? Array<number>(32).fill(0) : [0];
    hops.forEach((_, k) => {
      const path = hops.slice(0, k + 1);
      const raw = [1 | (type << 2), path.length, ...path, bytesOfHex(KEY)[0] ?? 0, ...ours, 1, 2];
      this.#say([0x88, 24, -80 & 0xff, ...raw], (ms * (k + 1)) / (hops.length + 2));
    });
    this.#say([0x88, 8, -95 & 0xff, 1 | (2 << 2), 1, 0x77, 0x99, 0x98, 1, 2], ms / 3);
  }

  #advertised(): void {
    const { settings } = this.repeater;
    this.repeaterName = settings.get('name') ?? this.repeaterName;
    const lat = Number(settings.get('lat') ?? this.at?.lat ?? 0);
    const lon = Number(settings.get('lon') ?? this.at?.lon ?? 0);
    if (lat !== 0 || lon !== 0) this.at = { lat, lon };
  }

  /** `writeContactRespFrame`, `MyMesh.cpp:171-192`. */
  #contact(
    key = KEY,
    name = this.repeaterName,
    at = this.at,
    hops: number[] | null = this.path,
  ): number[] {
    const size = this.#options.hashBytes ?? 1;
    const length = hops === null ? 0xff : ((size - 1) << 6) | hops.length;
    const path = (hops ?? []).flatMap((hop) =>
      padded(bytesOfHex(hop.toString(16).padStart(2 * size, '0')), size),
    );
    return [
      3,
      ...bytesOfHex(key),
      2,
      0,
      length,
      ...padded(path, 64),
      ...padded(utf8(name), 32),
      ...u32(0),
      ...u32(Math.round((at?.lat ?? 0) * 1e6) >>> 0),
      ...u32(Math.round((at?.lon ?? 0) * 1e6) >>> 0),
      ...u32(1_800_000_000),
    ];
  }
}
