// A repeater's region table and its commands, as in `src/helpers/RegionMap.cpp` and `handleRegionCmd`
// of `src/helpers/CommonCLI.cpp` at `repeater-v1.18.0`. Unproven: made from the source, not from a radio.

import type { Clock } from '../src/app/usb';

interface Entry {
  id: number;
  parent: number;
  denies: boolean;
  name: string;
}

// Bytes as the firmware counts them, in Node and in the browser (`?simulate`).
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);
const textOf = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

const MAX_REGIONS = 32;
const REPLY = 160;
const NAME = 30;

export class SimulatedTable {
  entries: Entry[] = [];
  wildcard: Entry = { id: 0, parent: 0, denies: false, name: '*' };
  homeId = 0;
  defaultId = 0;
  /** Tables saved. */
  saves = 0;
  #nextId = 1;
  /** As 1.15, which has no `region def`. */
  readonly #hasDef: boolean;

  constructor({ hasDef = true } = {}) {
    this.#hasDef = hasDef;
  }

  /** The reply to a region command. */
  command(line: string): string {
    const parts = line.trimStart().split(' ').slice(0, 4);
    const [, verb, name = '', parentName] = parts;
    if (this.#hasDef && /^region def( |$)/.test(line.trim()))
      return this.#def(line.trim().slice(10).trim());
    if (parts.length === 1) return cut(this.#tree());
    if (verb === 'save') {
      this.saves++;
      return 'OK';
    }
    if (verb === 'home') return this.#home(parts.length > 2 ? name : null);
    if (verb === 'default') return this.#default(parts.length > 2 ? name : null);
    if (parts.length < 3) return 'Err - ??';
    const found = this.#byPrefix(name);
    switch (verb) {
      case 'allowf':
      case 'denyf':
        if (!found) return 'Err - unknown region';
        found.denies = verb === 'denyf';
        return 'OK';
      case 'get': {
        if (!found) return 'Err - unknown region';
        const parent = this.#byId(found.parent);
        const flag = found.denies ? '' : 'F';
        return parent && parent.id !== 0
          ? ` ${found.name} (${parent.name}) ${flag}`
          : ` ${found.name} ${flag}`;
      }
      case 'put': {
        const parent = parentName === undefined ? this.wildcard : this.#byPrefix(parentName);
        if (!parent) return 'Err - unknown parent';
        const put = this.put(name, parent.id);
        if (!put) return 'Err - unable to put';
        put.denies = false;
        return 'OK - (flood allowed)';
      }
      case 'remove': {
        const region = this.find(name);
        if (!region) return 'Err - not found';
        if (region.id === 0 || this.entries.some(({ parent }) => parent === region.id)) {
          return 'Err - not empty';
        }
        this.entries = this.entries.filter((entry) => entry !== region);
        return 'OK';
      }
      case 'list':
        if (name !== 'allowed' && name !== 'denied') return "Err - use 'allowed' or 'denied'";
        return this.#list(name === 'denied');
      default:
        return 'Err - ??';
    }
  }

  put(name: string, parentId: number): Entry | null {
    if (![...bytesOf(name)].every(isNameByte)) return null;
    const found = this.find(name);
    if (found) {
      if (found.id === parentId) return null;
      found.parent = parentId;
      return found;
    }
    if (this.entries.length >= MAX_REGIONS) return null;
    const stored = textOf(bytesOf(name).subarray(0, NAME));
    const entry = { id: this.#nextId++, parent: parentId, denies: true, name: stored };
    this.entries.push(entry);
    return entry;
  }

  find(name: string): Entry | null {
    if (name === '*') return this.wildcard;
    return this.entries.find((entry) => noHash(entry.name) === noHash(name)) ?? null;
  }

  parentName(name: string): string | null {
    const parent = this.#byId(this.find(name)?.parent ?? 0);
    return !parent || parent.id === 0 ? null : noHash(parent.name);
  }

  #byPrefix(prefix: string): Entry | null {
    if (prefix === '*') return this.wildcard;
    const exact = this.find(prefix);
    return (
      exact ??
      this.entries.findLast((entry) => noHash(entry.name).startsWith(noHash(prefix))) ??
      null
    );
  }

  #byId(id: number): Entry | null {
    return id === 0 ? this.wildcard : (this.entries.find((entry) => entry.id === id) ?? null);
  }

  #def(payload: string): string {
    if (payload === '') return 'Err - empty def';
    let cursor = this.wildcard;
    for (const token of payload.split(/ +/)) {
      const [name = '', ...jumps] = token.split(/[|,]/);
      const jump = jumps.length > 0 ? jumps.join('|') : null;
      if (name === '') return 'Err - empty name';
      if (jump === '') return 'Err - empty jump';
      const region = this.put(name, cursor.id);
      if (!region) return `Err - put failed: ${name}`;
      region.denies = false;
      const target = jump === null ? region : this.#byPrefix(jump);
      if (!target) return `Err - unknown jump: ${String(jump)}`;
      cursor = target;
    }
    return cut(this.#tree());
  }

  #default(name: string | null): string {
    if (name === null) {
      const region = this.defaultId === 0 ? null : this.#byId(this.defaultId);
      return ` default scope is ${region ? region.name : '<null>'}`;
    }
    if (name === '<null>') {
      this.saves++;
      this.defaultId = 0;
      return ' default scope is now <null>';
    }
    const region = this.#byPrefix(name) ?? this.put(name, 0);
    if (!region) return 'Err - region table full';
    region.denies = false;
    this.saves++;
    this.defaultId = region.id;
    return ` default scope is now ${region.name}`;
  }

  #home(name: string | null): string {
    if (name === null) return ` home is ${this.#byId(this.homeId)?.name ?? '*'}`;
    const region = this.#byPrefix(name);
    if (!region) return 'Err - unknown region';
    this.homeId = region.id;
    return ` home is now ${region.name}`;
  }

  #list(denied: boolean): string {
    let list = this.wildcard.denies === denied ? '*,' : '';
    for (const entry of this.entries) {
      const name = noHash(entry.name);
      if (entry.denies === denied && bytesOf(list + name).length + 2 < REPLY) list += `${name},`;
    }
    return list === '' ? '-none-' : list.slice(0, -1);
  }

  #tree(): string {
    const lines: string[] = [];
    const add = (entry: Entry, depth: number): void => {
      const home = entry.id === this.homeId ? '^' : '';
      lines.push(`${' '.repeat(depth)}${noHash(entry.name)}${home}${entry.denies ? '' : ' F'}\n`);
      if (depth > 40) return;
      for (const child of this.entries) if (child.parent === entry.id) add(child, depth + 1);
    };
    add(this.wildcard, 0);
    return lines.join('');
  }
}

const noHash = (name: string): string => name.replace(/^#/, '');

const isNameByte = (byte: number): boolean =>
  byte === 0x2d || byte === 0x24 || byte === 0x23 || (byte >= 0x30 && byte <= 0x39) || byte >= 0x41;

/** One byte is for the end of the text. */
const cut = (reply: string): string =>
  bytesOf(reply).length < REPLY ? reply : textOf(bytesOf(reply).subarray(0, REPLY - 1));

/** A port and a clock: a repeater's text is heard as soon as it writes. */
export interface Wire {
  write: (bytes: Uint8Array) => Promise<void>;
  listen: (heard: (text: string | null) => void) => void;
}

/** Time that passes only when the run waits. */
export class SimulatedClock {
  ms = 0;
  now = (): number => this.ms;
  wait = (ms: number): Promise<void> => {
    this.ms += ms;
    return Promise.resolve();
  };
}

export interface RepeaterOptions {
  /** Until then the port is dead, as while it starts (USB-15). */
  startMs?: number;
  version?: string;
  role?: string;
  board?: string;
  tx?: number;
  powerSaving?: boolean;
  gpsAdvert?: 'none' | 'prefs' | 'share';
  /** Built with GPS (`ENV_INCLUDE_GPS`); without, its commands are unknown (`CommonCLI.cpp:346-438`). */
  hasGps?: boolean;
  /** Replies in place of its own; null is none. */
  replies?: Record<string, string | null>;
}

/** What `get` answers before anything is set (`CommonCLI.cpp:700-833`, `CommonRadioPrefs.cpp:32-37,175-177`). */
const GETS: Record<string, string> = {
  radio: '869.6179809,62.500,8,8',
  'path.hash.mode': '0',
  'advert.interval': '0',
  'flood.advert.interval': '12',
  'flood.max.unscoped': '64',
  lat: '0.0',
  lon: '0.0',
  'owner.info': '',
};

/**
 * A repeater on USB, as the serial loop of `examples/simple_repeater/main.cpp:125-163` and the
 * replies of `src/helpers/CommonCLI.cpp` at `repeater-v1.18.0`, and what 1.19.0 changed in them. Unproven: made from the source.
 */
export class SimulatedRepeater {
  readonly table = new SimulatedTable();
  /** The commands it ran, in order. */
  readonly ran: string[] = [];
  /** What each write held, as text. */
  readonly writes: string[] = [];
  readonly settings = new Map<string, string>();
  powerSaving: boolean;
  tx: number;
  gpsAdvert: string;
  clockSeconds = 0;
  isRestarted = false;
  readonly #options: RepeaterOptions;
  readonly #clock: Clock;
  #command = '';
  #heard: ((text: string | null) => void) | null = null;
  #isLost = false;

  constructor(clock: Clock, options: RepeaterOptions = {}) {
    this.#clock = clock;
    this.#options = options;
    this.powerSaving = options.powerSaving ?? false;
    this.tx = options.tx ?? 22;
    this.gpsAdvert = options.gpsAdvert ?? 'none';
  }

  readonly port: Wire = {
    write: (bytes) => {
      if (this.#isLost) return Promise.reject(new Error('lost'));
      const text = new TextDecoder().decode(bytes);
      this.writes.push(text);
      if (this.#clock.now() >= (this.#options.startMs ?? 0)) this.#read(text);
      return Promise.resolve();
    },
    listen: (heard) => {
      this.#heard = heard;
    },
  };

  /** The cable is pulled. */
  lose(): void {
    this.#isLost = true;
    this.#heard?.(null);
  }

  #read(text: string): void {
    for (const c of text) {
      if (c !== '\n') {
        this.#command += c;
        this.#print(c);
      }
      if (this.#command.length === 159) this.#command = `${this.#command.slice(0, 158)}\r`;
      if (this.#command.endsWith('\r')) {
        this.#print('\n');
        const command = this.#command.slice(0, -1);
        this.#command = '';
        this.ran.push(command);
        const reply = this.reply(command);
        if (reply) this.#print(`  -> ${reply}\r\n`);
      }
    }
  }

  #print(text: string): void {
    this.#heard?.(text);
  }

  /** Its reply to a command, as `CommonCLI.cpp` gives it; null is none. */
  reply(command: string): string | null {
    const replies = this.#options.replies ?? {};
    if (command in replies) return replies[command] ?? null;
    const [verb = '', rest = ''] = command.split(/ (.*)/);
    const is119 = /^v1\.19\./.test(this.#options.version ?? '');
    if (verb === 'gps' && this.#options.hasGps === false) return 'Unknown command';
    if (command === 'ver') return this.#options.version ?? 'v1.18.0 (Build: 15 Oct 2026)';
    if (command === 'get role') return `> ${this.#options.role ?? 'repeater'}`;
    if (command === 'board') return this.#options.board ?? 'Heltec V3';
    if (command === 'get tx') return `> ${String(this.tx)}`;
    if (command === 'get public.key') return `> ${'ab'.repeat(32)}`;
    if (command === 'gps advert') return `> ${this.gpsAdvert}`;
    if (command === 'gps on') return is119 ? 'Error, gps toggle not found' : 'gps toggle not found';
    if (command === 'powersaving') return this.powerSaving ? 'on' : 'off';
    if (command === 'powersaving off') {
      this.powerSaving = false;
      return 'off';
    }
    if (command === 'powersaving on') {
      this.powerSaving = true;
      return 'on - After 2 minutes';
    }
    if (command === 'reboot') {
      this.isRestarted = true;
      return null;
    }
    if (command === 'advert') return 'OK - Advert sent';
    // Over the mesh the companion's time comes with it; here the computer's clock is ahead.
    if (command === 'clock sync') return 'OK - clock set: 10:00 - 26/11/2026 UTC';
    if (verb === 'region') return this.table.command(command);
    // `CommonCLI.cpp:270-280,496-502@repeater-v1.19.0`.
    const guest = this.settings.get('guest.password') ?? '';
    if (is119 && verb === 'password' && rest === guest) {
      return 'Error, must differ from guest and ro passwords';
    }
    if (verb === 'password') return `password now: ${rest.slice(0, 15)}`;
    if (verb === 'time') {
      const seconds = Number(rest);
      if (seconds <= this.clockSeconds) return '(ERR: clock cannot go backwards)';
      this.clockSeconds = seconds;
      return 'OK - clock set: 10:00 - 26/11/2026 UTC';
    }
    if (command.startsWith('gps advert ')) {
      this.gpsAdvert = rest.slice(7);
      return is119 ? 'OK' : 'ok';
    }
    if (is119 && command.startsWith('set advert.loc ')) {
      this.gpsAdvert = rest.slice(11);
      return 'OK';
    }
    if (verb === 'get') {
      const value = this.settings.get(rest) ?? GETS[rest];
      return value === undefined ? `??: ${rest}` : `> ${value}`;
    }
    if (verb === 'set') {
      const [name = '', value = ''] = rest.split(/ (.*)/);
      this.settings.set(name, value);
      if (name === 'tx') this.tx = Number(value);
      return 'OK';
    }
    return 'Unknown command';
  }
}
