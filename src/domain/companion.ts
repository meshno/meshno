// The user's companion and what it carries to a repeater, as `examples/companion_radio/MyMesh.cpp`
// writes and reads its frames at `companion-v1.18.0` (chapter 07). Each frame is one command or
// one answer; over USB it is wrapped as `ArduinoSerialInterface.cpp` does, over Bluetooth it is
// one write or notification.
import { bytesOf, hasControl } from './settings';

/** The UART service a companion offers over Bluetooth (`esp32/SerialBLEInterface.cpp:7-9`). */
export const UART = {
  service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  /** Written by the page. */
  toCompanion: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  /** Notified by the companion. */
  fromCompanion: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
};

/** The longest frame in either direction (`BaseSerialInterface.h:5`). */
const MOST_FRAME = 176;
/** The frames of protocol 3 carry how well a message was heard (`MyMesh.cpp:442-447`). */
const PROTOCOL = 3;
/** A command before its tag, MESH-45: 160 with it (`BaseChatMesh.h:8`). */
export const COMMAND_BYTES = 157;
/** A login's password (MESH-30). */
const LOGIN_BYTES = 15;
const KEY_BYTES = 32;
const PREFIX_BYTES = 6;
/** `ADV_TYPE_REPEATER`, `AdvertDataHelpers.h:9`. */
export const REPEATER = 2;
/** `TXT_TYPE_CLI_DATA` and `TXT_TYPE_SIGNED_PLAIN`, `TxtDataHelpers.h:7-8`. */
const CLI = 1;
const SIGNED = 2;

/** The command codes used, `MyMesh.cpp:9-68`. */
const ASK = {
  appStart: 1,
  sendText: 2,
  contacts: 4,
  setTime: 6,
  nextMessage: 10,
  resetPath: 13,
  battery: 20,
  deviceQuery: 22,
  login: 26,
  status: 27,
  binary: 50,
} as const;

/** `REQ_TYPE_GET_NEIGHBOURS`, version 0, newest first (`simple_repeater/MyMesh.cpp:50,276-290`). */
const NEIGHBOURS = 6;

// --- USB

/** A frame as the page sends it over USB: `<`, its length in two bytes, low first, and the frame. */
export function wrapForUsb(frame: Uint8Array): Uint8Array {
  const wrapped = new Uint8Array(frame.length + 3);
  wrapped.set([0x3c, frame.length & 0xff, frame.length >> 8]);
  wrapped.set(frame, 3);
  return wrapped;
}

/**
 * The frames in what a companion gives over USB, which comes in pieces: `>`, a length in two bytes,
 * low first, and the frame (`ArduinoSerialInterface.cpp:24-37`). Bytes outside a frame are passed
 * over, as the companion passes over those before a `<` (`:44-49`).
 */
export class UsbFrames {
  #bytes: number[] = [];

  read(chunk: Uint8Array): Uint8Array[] {
    this.#bytes.push(...chunk);
    const frames: Uint8Array[] = [];
    for (;;) {
      const start = this.#bytes.indexOf(0x3e);
      if (start < 0) {
        this.#bytes = [];
        return frames;
      }
      const length = (this.#bytes[start + 1] ?? 0) | ((this.#bytes[start + 2] ?? 0) << 8);
      // A length no frame has is not a header.
      if (this.#bytes.length >= start + 3 && (length === 0 || length > MOST_FRAME)) {
        this.#bytes.splice(0, start + 1);
        continue;
      }
      if (this.#bytes.length < start + 3 + length) {
        this.#bytes.splice(0, start);
        return frames;
      }
      frames.push(Uint8Array.from(this.#bytes.slice(start + 3, start + 3 + length)));
      this.#bytes.splice(0, start + 3 + length);
    }
  }
}

// --- Commands

/** A public key, or the prefix of one, as lower-case hex. */
export type Hex = string;

const bytesOfHex = (hex: Hex): number[] =>
  Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(2 * i, 2 * i + 2), 16));
const hexOf = (bytes: Uint8Array): Hex =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const utf8 = (text: string): number[] => Array.from(new TextEncoder().encode(text));
const u32 = (n: number): number[] => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, n >>> 24];

export interface NeighboursAsked {
  offset: number;
  count: number;
  keyBytes: number;
  random: readonly number[];
}

/** The frames the page sends. */
export const ask = {
  /** Which protocol the page reads; answered by the companion's version (`MyMesh.cpp:1056-1075`). */
  deviceQuery: () => Uint8Array.of(ASK.deviceQuery, PROTOCOL),
  /** Seven bytes reserved, then the page's name (`MyMesh.cpp:1076-1117`). */
  appStart: () => Uint8Array.from([ASK.appStart, 0, 0, 0, 0, 0, 0, 0, ...utf8('MeshNO')]),
  /** In seconds since 1970; refused when it is behind the companion's (`MyMesh.cpp:1287-1296`). */
  setTime: (seconds: number) => Uint8Array.from([ASK.setTime, ...u32(seconds)]),
  contacts: () => Uint8Array.of(ASK.contacts),
  /** The password's first 15 bytes (MESH-30, `MyMesh.cpp:1577-1598`). */
  login: (key: Hex, password: string) =>
    Uint8Array.from([ASK.login, ...bytesOfHex(key), ...utf8(password).slice(0, LOGIN_BYTES)]),
  /**
   * A command, as already tagged. The companion stamps it with its own clock, and the attempt,
   * 0 to 3, makes each sending differ (`MyMesh.cpp:1132-1157`, `BaseChatMesh.cpp:498`).
   */
  command: (key: Hex, text: string, attempt: number) =>
    Uint8Array.from([
      ASK.sendText,
      CLI,
      attempt & 3,
      0,
      0,
      0,
      0,
      ...bytesOfHex(key).slice(0, PREFIX_BYTES),
      ...utf8(text),
    ]),
  resetPath: (key: Hex) => Uint8Array.from([ASK.resetPath, ...bytesOfHex(key)]),
  status: (key: Hex) => Uint8Array.from([ASK.status, ...bytesOfHex(key)]),
  /**
   * A page of the repeater's neighbours: how many, from where, newest first, with how many bytes of
   * each key, and four random bytes that make each request differ (TIME-50, `MyMesh.cpp:1720-1740`).
   */
  neighbours: (key: Hex, { offset, count, keyBytes, random }: NeighboursAsked) =>
    Uint8Array.from([
      ASK.binary,
      ...bytesOfHex(key),
      NEIGHBOURS,
      0,
      count,
      offset & 0xff,
      offset >> 8,
      0,
      keyBytes,
      ...random.slice(0, 4),
    ]),
  nextMessage: () => Uint8Array.of(ASK.nextMessage),
  battery: () => Uint8Array.of(ASK.battery),
};

// --- Answers

/** The path to a contact: unknown, or the hash of each repeater on it, nearest first. */
export type Path = 'unknown' | Hex[];

export interface Contact {
  key: Hex;
  type: number;
  name: string;
  path: Path;
  /** Degrees, or null where the advert had none: both 0 (`chat:193-196`). */
  at: { lat: number; lon: number } | null;
  /** When the companion last heard it, by its own clock, s (MESH-21, `chat:197-198`). */
  heard: number;
}

/** How a repeater fares, from its `RepeaterStats` (MESH-154, `simple_repeater/MyMesh.h:44-60`). */
export interface Health {
  /** dBm. */
  noiseFloor: number;
  lastRssi: number;
  /** dB. */
  lastSnr: number;
  /** Seconds sending and hearing, since its start. */
  sentSeconds: number;
  heardSeconds: number;
  floodsSent: number;
  directSent: number;
  floodsHeard: number;
  directHeard: number;
  floodDuplicates: number;
  directDuplicates: number;
  errors: number;
  /** Packets waiting to be sent. */
  queued: number;
}

export type Answer =
  | { kind: 'ok' }
  | { kind: 'error'; code: number }
  | { kind: 'device'; version: string }
  /** Its name, key, and own position from its prefs, null at 0, 0 (MAP-49). */
  | { kind: 'self'; name: string; key: Hex; at: { lat: number; lon: number } | null }
  /** A packet the companion heard, as it came off the air (`MyMesh.cpp:291-302`). */
  | { kind: 'heard'; raw: Uint8Array }
  | { kind: 'contactsStart' }
  | { kind: 'contact'; contact: Contact }
  | { kind: 'contactsEnd' }
  /** A login, command or request under way, and how long the companion expects it to take, ms. */
  | { kind: 'sent'; isFlood: boolean; tag: number; expected: number }
  | { kind: 'login'; from: Hex; isAdmin: boolean }
  | { kind: 'loginFailed'; from: Hex }
  /** The answer to a binary request, by the tag its `sent` gave (`MyMesh.cpp:750-775`). */
  | { kind: 'binary'; tag: number; data: Uint8Array }
  /** A status request's answer: the time since the repeater started, s, and how it fares. */
  | { kind: 'status'; from: Hex; upSeconds: number; health: Health | null }
  /**
   * A message; `snr` is in dB. A command's reply is one of type CLI. `hops` is how many it came
   * over by flood, or null where it came direct along a path (MESH-150).
   */
  | {
      kind: 'message';
      from: Hex;
      isCommand: boolean;
      text: string;
      snr: number;
      hops: number | null;
    }
  /** A contact's path changed, as an answer to a flood found one (`MyMesh.cpp:409-412`). */
  | { kind: 'pathUpdated'; key: Hex }
  /** A channel's message, its text with the sender's name before it; data has no text. */
  | { kind: 'channel'; index: number; text: string | null }
  | { kind: 'noMoreMessages' }
  | { kind: 'messageWaiting' }
  | { kind: 'battery'; millivolts: number }
  /** Anything else, which the page does not wait for. */
  | { kind: 'other'; code: number };

/** Answer codes, `MyMesh.cpp:75-133`. */
const ANSWER = {
  ok: 0,
  error: 1,
  contactsStart: 2,
  contact: 3,
  contactsEnd: 4,
  self: 5,
  sent: 6,
  noMoreMessages: 10,
  battery: 12,
  device: 13,
  message: 16,
  channel: 17,
  channelData: 27,
  pathUpdated: 0x81,
  messageWaiting: 0x83,
  heard: 0x88,
  login: 0x85,
  loginFailed: 0x86,
  status: 0x87,
  binary: 0x8c,
} as const;

/** A frame from the companion; one cut short of what its kind needs is `other`. */
export function readAnswer(frame: Uint8Array): Answer {
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  const code = frame[0] ?? -1;
  const has = (length: number) => frame.length >= length;
  const text = (from: number, to = frame.length) => {
    const bytes = frame.subarray(from, to);
    const end = bytes.indexOf(0);
    return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end));
  };
  const prefix = (from: number) => hexOf(frame.subarray(from, from + PREFIX_BYTES));

  switch (code) {
    case ANSWER.ok:
      return { kind: 'ok' };
    case ANSWER.error:
      return { kind: 'error', code: frame[1] ?? 0 };
    case ANSWER.contactsStart:
      return { kind: 'contactsStart' };
    case ANSWER.contactsEnd:
      return { kind: 'contactsEnd' };
    case ANSWER.noMoreMessages:
      return { kind: 'noMoreMessages' };
    case ANSWER.messageWaiting:
      return { kind: 'messageWaiting' };
    // Code, protocol, contacts, channels, PIN 4, date 12, maker 40, version 20 (`MyMesh.cpp:1059-1072`).
    case ANSWER.device:
      if (has(61)) return { kind: 'device', version: text(60, 80) };
      break;
    // Code, type, power, most power, key 32, latitude and longitude × 10⁶, then 14 bytes more, and
    // the name after 57 bytes in all (`MyMesh.cpp:1084-1116`).
    case ANSWER.self:
      if (has(58)) {
        const lat = view.getInt32(36, true);
        const lon = view.getInt32(40, true);
        const at = lat === 0 && lon === 0 ? null : { lat: lat / 1e6, lon: lon / 1e6 };
        return { kind: 'self', name: text(58), key: hexOf(frame.subarray(4, 36)), at };
      }
      break;
    // Code, SNR × 4, RSSI, then the packet.
    case ANSWER.heard:
      if (has(4)) return { kind: 'heard', raw: frame.slice(3) };
      break;
    case ANSWER.pathUpdated:
      if (has(1 + KEY_BYTES))
        return { kind: 'pathUpdated', key: hexOf(frame.subarray(1, 1 + KEY_BYTES)) };
      break;
    case ANSWER.contact:
      if (has(148)) return { kind: 'contact', contact: readContact(frame, view) };
      break;
    case ANSWER.sent:
      if (has(10))
        return {
          kind: 'sent',
          isFlood: frame[1] === 1,
          tag: view.getUint32(2, true),
          expected: view.getUint32(6, true),
        };
      break;
    // Code, reserved, the tag, then what the repeater answered after its own copy of the tag; one
    // that no longer waits has the same form (`MyMesh.cpp:750-775`).
    case ANSWER.binary:
      if (has(6)) return { kind: 'binary', tag: view.getUint32(2, true), data: frame.slice(6) };
      break;
    // Code, whether admin, key prefix (`MyMesh.cpp:694-722`).
    case ANSWER.login:
      if (has(8)) return { kind: 'login', from: prefix(2), isAdmin: frame[1] === 1 };
      break;
    case ANSWER.loginFailed:
      if (has(8)) return { kind: 'loginFailed', from: prefix(2) };
      break;
    // Code, reserved, key prefix, then `RepeaterStats` from 8 (`MyMesh.cpp:723-736`,
    // `simple_repeater/MyMesh.h:44-60`); an older one may end after the time since start.
    case ANSWER.status:
      if (has(32))
        return {
          kind: 'status',
          from: prefix(2),
          upSeconds: view.getUint32(28, true),
          health: has(64) ? healthOf(view) : null,
        };
      break;
    // Code, SNR × 4, two reserved, key prefix, path, type, time 4, then the text; a signed one
    // has the sender's prefix of 4 before it (`MyMesh.cpp:440-470`).
    case ANSWER.message:
      if (has(16)) {
        const type = frame[11];
        return {
          kind: 'message',
          from: prefix(4),
          isCommand: type === CLI,
          text: text(type === SIGNED ? 20 : 16),
          snr: view.getInt8(1) / 4,
          // The path length of a flood, its hash size in the top two bits; 0xFF along a path.
          hops: frame[10] === 0xff ? null : (frame[10] ?? 0) & 63,
        };
      }
      break;
    // Code, SNR × 4, two reserved, channel, path length, type, time 4, then the text
    // (`MyMesh.cpp:558-583`); channel data is queued as one too (`MyMesh.cpp:218-221`).
    case ANSWER.channel:
      if (has(11)) return { kind: 'channel', index: frame[4] ?? 0, text: text(11) };
      break;
    case ANSWER.channelData:
      return { kind: 'channel', index: frame[4] ?? 0, text: null };
    case ANSWER.battery:
      if (has(3)) return { kind: 'battery', millivolts: view.getUint16(1, true) };
      break;
  }
  return { kind: 'other', code };
}

function healthOf(view: DataView): Health {
  const u16 = (at: number): number => view.getUint16(8 + at, true);
  const u32 = (at: number): number => view.getUint32(8 + at, true);
  return {
    queued: u16(2),
    noiseFloor: view.getInt16(8 + 4, true),
    lastRssi: view.getInt16(8 + 6, true),
    sentSeconds: u32(16),
    floodsSent: u32(24),
    directSent: u32(28),
    floodsHeard: u32(32),
    directHeard: u32(36),
    errors: u16(40),
    lastSnr: view.getInt16(8 + 42, true) / 4,
    directDuplicates: u16(44),
    floodDuplicates: u16(46),
    heardSeconds: u32(48),
  };
}

/** Requests, messages and logins, which carry the hash of whom they are for first (`Packet.h:19-26`). */
const ADDRESSED = [0x00, 0x02, 0x07];

/**
 * The hash of the repeater that passed on this packet, if it is our own flood to `to`: a flood of
 * ours, for `to`, with the hash of the last that passed it on at the end of its path (MESH-155,
 * `Packet.cpp:65-85`, `Mesh.cpp`). Of a login, the sender's whole key follows; else its hash.
 */
export function passedOnBy(raw: Uint8Array, to: Hex, from: Hex): Hex | null {
  const header = raw[0] ?? 0;
  const route = header & 0x03;
  const type = (header >> 2) & 0x0f;
  if (route > 1 || !ADDRESSED.includes(type)) return null;
  let i = route === 0 ? 5 : 1;
  const length = raw[i++] ?? 0;
  const size = (length >> 6) + 1;
  const count = length & 63;
  if (count === 0 || size === 4) return null;
  const path = raw.subarray(i, i + size * count);
  const payload = raw.subarray(i + size * count);
  const isOurs =
    hexOf(payload.subarray(0, 1)) === to.slice(0, 2) &&
    (type === 0x07
      ? hexOf(payload.subarray(1, 33)) === from
      : hexOf(payload.subarray(1, 2)) === from.slice(0, 2));
  return isOurs ? hexOf(path.subarray((count - 1) * size)) : null;
}

/** As `writeContactRespFrame` writes it (`MyMesh.cpp:171-192`). */
function readContact(frame: Uint8Array, view: DataView): Contact {
  const name = frame.subarray(100, 132);
  const end = name.indexOf(0);
  const lat = view.getInt32(136, true);
  const lon = view.getInt32(140, true);
  return {
    key: hexOf(frame.subarray(1, 1 + KEY_BYTES)),
    type: frame[33] ?? 0,
    name: new TextDecoder().decode(end < 0 ? name : name.subarray(0, end)),
    path: pathOf(frame[35] ?? 0xff, frame.subarray(36, 100)),
    at: lat === 0 && lon === 0 ? null : { lat: lat / 1e6, lon: lon / 1e6 },
    heard: view.getUint32(144, true),
  };
}

/**
 * The path from a contact's path length byte, which holds the size of each hash less one in its top two
 * bits and their number in the low six; `0xFF` is none known, and a size of 4 or more bytes than
 * the path holds is no known path either (MESH-22, `Packet.h:79-80`, `Packet.cpp:13-18`, `ContactInfo.h:6`).
 */
export function pathOf(length: number, path: Uint8Array): Path {
  const size = (length >> 6) + 1;
  const count = length & 63;
  if (length === 0xff || size === 4 || size * count > path.length) return 'unknown';
  return Array.from({ length: count }, (_, i) => hexOf(path.subarray(i * size, (i + 1) * size)));
}

/** The contacts whose key starts with a hash or a key's first bytes: all of them, not a guess (MESH-23). */
export const contactsByHash = (hash: Hex, contacts: readonly Contact[]): Contact[] =>
  contacts.filter(({ key }) => key.startsWith(hash));

/** The names of those a hop's hash matches (MESH-23). */
export const hopNames = (hop: Hex, contacts: readonly Contact[]): string[] =>
  contactsByHash(hop, contacts).map(({ name }) => name);

// --- Tags

const TAG = /^[0-9a-z]{2}\|/;
const SIGNS = '0123456789abcdefghijklmnopqrstuvwxyz';
/** Every tag, 1296, more than the 1000 that must differ (MESH-41). */
const TAGS = SIGNS.length ** 2;

/** Tags in turn from a random start, so none comes again within 1296 commands (MESH-41). */
export class Tags {
  #next: number;

  constructor(random: () => number = Math.random) {
    this.#next = Math.floor(random() * TAGS);
  }

  next(): string {
    const n = this.#next;
    this.#next = (n + 1) % TAGS;
    return `${SIGNS[Math.floor(n / SIGNS.length)] ?? ''}${SIGNS[n % SIGNS.length] ?? ''}`;
  }
}

/**
 * `region` alone and `region def …` go without a tag: their reply, the tree from `*`, has no room
 * for one (MESH-42, `CommonCLI.cpp:894-910`).
 */
export const goesUntagged = (command: string): boolean =>
  command === 'region' || command === 'region def' || command.startsWith('region def ');

/** Whether a command may be carried: not empty, at most 157 bytes, no control character (MESH-45, MESH-46). */
export const isCarried = (command: string): boolean =>
  command !== '' && bytesOf(command) <= COMMAND_BYTES && !hasControl(command);

/**
 * A reply's text without its tag, if it is the reply to a command sent with these tags; with none,
 * to one sent without a tag. For those of MESH-42 it starts with `*` or `Err`. Anything else is
 * late, or another's, and is null (MESH-41, MESH-43, MESH-44).
 */
export function replyTo(reply: string, tags: readonly string[], command: string): string | null {
  if (tags.length > 0) {
    return TAG.test(reply) && tags.includes(reply.slice(0, 2)) ? reply.slice(3) : null;
  }
  if (TAG.test(reply)) return null;
  if (goesUntagged(command) && !reply.startsWith('*') && !reply.startsWith('Err')) return null;
  return reply;
}

// --- Battery

/** At this share or less the companion may switch off (MESH-16). */
const LOW = 15;

/**
 * The companion's battery as volts and an estimated share, 3.0 V as 0 and 4.2 V as 100, as its own
 * screen draws it; outside 2.5 to 4.5 V it is no single cell, and null (MESH-16,
 * `ui-new/UITask.cpp:128`).
 */
export function batteryOf(
  millivolts: number,
): { volts: number; percent: number; isLow: boolean } | null {
  if (millivolts < 2500 || millivolts > 4500) return null;
  const percent = Math.min(100, Math.max(0, Math.round((millivolts - 3000) / 12)));
  return { volts: millivolts / 1000, percent, isLow: percent <= LOW };
}
