import { describe, expect, it } from 'vitest';
import {
  ask,
  batteryOf,
  hopNames,
  isCarried,
  passedOnBy,
  readAnswer,
  replyTo,
  Tags,
  UsbFrames,
  pathOf,
  wrapForUsb,
  type Contact,
} from './companion';

const KEY = 'a1b2c3d4e5f6'.padEnd(64, '0');
const keyBytes = Array.from({ length: 32 }, (_, i) => parseInt(KEY.slice(2 * i, 2 * i + 2), 16));
const utf8 = (text: string) => Array.from(new TextEncoder().encode(text));
const u32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, n >>> 24];
const i32 = (n: number) => u32(n >>> 0);
const padded = (text: string, length: number) =>
  [...utf8(text), ...Array<number>(length).fill(0)].slice(0, length);

/** A contact as `writeContactRespFrame` writes it (`MyMesh.cpp:171-192`). */
function contactFrame(
  pathLength: number,
  path: number[],
  [lat, lon]: [number, number],
  name = 'NO-5003 Fløyen',
): Uint8Array {
  return Uint8Array.from([
    3,
    ...keyBytes,
    2,
    0,
    pathLength,
    ...[...path, ...Array<number>(64).fill(0)].slice(0, 64),
    ...padded(name, 32),
    ...u32(1_700_000_000),
    ...i32(Math.round(lat * 1e6)),
    ...i32(Math.round(lon * 1e6)),
    ...u32(1_800_000_000),
  ]);
}

describe('over USB', () => {
  it('a frame is sent after `<` and its length, low byte first', () => {
    expect([...wrapForUsb(Uint8Array.of(22, 3))]).toEqual([0x3c, 2, 0, 22, 3]);
    expect([...wrapForUsb(new Uint8Array(300)).subarray(0, 3)]).toEqual([0x3c, 44, 1]);
  });

  it('frames are found after `>` and their length, in pieces, past other bytes', () => {
    const frames = new UsbFrames();
    expect(frames.read(Uint8Array.from([...utf8('boot\r\n'), 0x3e, 3]))).toEqual([]);
    expect(frames.read(Uint8Array.of(0, 1, 2))).toEqual([]);
    expect(frames.read(Uint8Array.of(3, 0x3e, 1, 0, 0, 0x3e))).toEqual([
      Uint8Array.of(1, 2, 3),
      Uint8Array.of(0),
    ]);
    expect(frames.read(Uint8Array.of(2, 0, 9, 9))).toEqual([Uint8Array.of(9, 9)]);
  });

  it('a `>` with a length no frame has is passed over', () => {
    const frames = new UsbFrames();
    expect(frames.read(Uint8Array.of(0x3e, 0, 0, 0x3e, 0xff, 0xff, 0x3e, 1, 0, 7))).toEqual([
      Uint8Array.of(7),
    ]);
  });
});

describe('the frames sent', () => {
  it('ask for protocol 3, and start as MeshNO (`MyMesh.cpp:1056,1076`)', () => {
    expect([...ask.deviceQuery()]).toEqual([22, 3]);
    expect([...ask.appStart()]).toEqual([1, 0, 0, 0, 0, 0, 0, 0, ...utf8('MeshNO')]);
  });

  it('set the time in seconds, low byte first', () => {
    expect([...ask.setTime(0x6543_2100)]).toEqual([6, 0x00, 0x21, 0x43, 0x65]);
  });

  it('log in with the key and at most the password’s first 15 bytes (MESH-30)', () => {
    expect([...ask.login(KEY, '')]).toEqual([26, ...keyBytes]);
    expect([...ask.login(KEY, 'æøå-æøå-æøå')]).toEqual([
      26,
      ...keyBytes,
      ...utf8('æøå-æøå-æøå').slice(0, 15),
    ]);
  });

  it('carry a command as CLI data, with its attempt, to the key’s first 6 bytes', () => {
    expect([...ask.command(KEY, 'k3|ver', 5)]).toEqual([
      2,
      1,
      1,
      0,
      0,
      0,
      0,
      ...keyBytes.slice(0, 6),
      ...utf8('k3|ver'),
    ]);
  });

  it('name the whole key to forget a path or ask the status', () => {
    expect([...ask.resetPath(KEY)]).toEqual([13, ...keyBytes]);
    expect([...ask.status(KEY)]).toEqual([27, ...keyBytes]);
  });

  it('ask for a page of neighbours, newest first, with eight bytes of each key (TIME-50)', () => {
    const asked = ask.neighbours(KEY, {
      offset: 266,
      count: 10,
      keyBytes: 8,
      random: [1, 2, 3, 4],
    });
    expect([...asked]).toEqual([50, ...keyBytes, 6, 0, 10, 10, 1, 0, 8, 1, 2, 3, 4]);
  });
});

describe('an answer', () => {
  it('gives the companion’s version (MESH-05)', () => {
    const frame = Uint8Array.from([
      13,
      14,
      175,
      40,
      ...u32(123456),
      ...padded('15 Oct 2026', 12),
      ...padded('Heltec V3', 40),
      ...padded('v1.18.0', 20),
      0,
      1,
    ]);
    expect(readAnswer(frame)).toEqual({ kind: 'device', version: 'v1.18.0' });
  });

  it('gives the companion’s name, and its own position where it has one (MAP-49)', () => {
    const frame = (lat: number, lon: number) =>
      Uint8Array.from([
        5,
        1,
        22,
        22,
        ...keyBytes,
        ...u32(lat >>> 0),
        ...u32(lon >>> 0),
        ...Array<number>(14).fill(0),
        ...utf8('Pocket T1000'),
      ]);
    expect(readAnswer(frame(0, 0))).toEqual({
      kind: 'self',
      name: 'Pocket T1000',
      key: KEY,
      at: null,
    });
    expect(readAnswer(frame(60_391_000, -5_322_000))).toMatchObject({
      at: { lat: 60.391, lon: -5.322 },
    });
  });

  it('tells our own flood to a repeater, passed on, by the last hash on its path (MESH-155)', () => {
    const ours = '0a'.repeat(32);
    // A message: flood, type 2; two hashes on its path; for a1, from 0a.
    const message = Uint8Array.from([1 | (2 << 2), 2, 0x3c, 0x61, 0xa1, 0x0a, 9, 9]);
    expect(passedOnBy(message, KEY, ours)).toBe('61');
    // A login carries our whole key; with transport codes, the path length comes after four bytes.
    const login = Uint8Array.from([
      0 | (7 << 2),
      1,
      2,
      3,
      4,
      1,
      0x3c,
      0xa1,
      ...Array<number>(32).fill(0x0a),
    ]);
    expect(passedOnBy(login, KEY, ours)).toBe('3c');
    // Not ours, not for it, along a path, or not yet passed on.
    expect(passedOnBy(Uint8Array.from([1 | (2 << 2), 1, 0x3c, 0xa1, 0x0b]), KEY, ours)).toBeNull();
    expect(passedOnBy(Uint8Array.from([1 | (2 << 2), 1, 0x3c, 0xa2, 0x0a]), KEY, ours)).toBeNull();
    expect(passedOnBy(Uint8Array.from([2 | (2 << 2), 1, 0x3c, 0xa1, 0x0a]), KEY, ours)).toBeNull();
    expect(passedOnBy(Uint8Array.from([1 | (2 << 2), 0, 0xa1, 0x0a]), KEY, ours)).toBeNull();
  });

  it('says whose path changed (`MyMesh.cpp:409-412`)', () => {
    expect(readAnswer(Uint8Array.from([0x81, ...keyBytes]))).toEqual({
      kind: 'pathUpdated',
      key: KEY,
    });
  });

  it('gives a contact, its path and position, and when the companion heard it (MESH-21)', () => {
    expect(readAnswer(contactFrame(0x42, [0xab, 0xcd, 0xef, 0x01], [60.3975, 5.3245]))).toEqual({
      kind: 'contact',
      contact: {
        key: KEY,
        type: 2,
        name: 'NO-5003 Fløyen',
        path: ['abcd', 'ef01'],
        at: { lat: 60.3975, lon: 5.3245 },
        heard: 1_800_000_000,
      },
    });
    const far = readAnswer(contactFrame(0xff, [], [0, 0], 'x'.repeat(32)));
    expect(far.kind === 'contact' && [far.contact.path, far.contact.at, far.contact.name]).toEqual([
      'unknown',
      null,
      'x'.repeat(32),
    ]);
    const south = readAnswer(contactFrame(0, [], [-33.9, -18.4]));
    expect(south.kind === 'contact' && south.contact.at).toEqual({ lat: -33.9, lon: -18.4 });
  });

  it('gives how long the companion expects a request to take, whether it floods, and its tag', () => {
    expect(readAnswer(Uint8Array.from([6, 1, ...u32(0xdeadbeef), ...u32(4200)]))).toEqual({
      kind: 'sent',
      isFlood: true,
      tag: 0xdeadbeef,
      expected: 4200,
    });
  });

  it('gives a binary answer by its tag, with what the repeater sent after it (`MyMesh.cpp:750-775`)', () => {
    expect(readAnswer(Uint8Array.from([0x8c, 0, ...u32(77), 12, 0, 0, 0]))).toEqual({
      kind: 'binary',
      tag: 77,
      data: Uint8Array.from([12, 0, 0, 0]),
    });
  });

  it('says whether a login is as admin (`simple_repeater/MyMesh.cpp:136`)', () => {
    const login = (isAdmin: number) =>
      readAnswer(Uint8Array.from([0x85, isAdmin, ...keyBytes.slice(0, 6), ...u32(1), 3, 1]));
    expect(login(1)).toEqual({ kind: 'login', from: KEY.slice(0, 12), isAdmin: true });
    expect(login(0)).toEqual({ kind: 'login', from: KEY.slice(0, 12), isAdmin: false });
    expect(readAnswer(Uint8Array.from([0x86, 0, ...keyBytes.slice(0, 6)]))).toEqual({
      kind: 'loginFailed',
      from: KEY.slice(0, 12),
    });
  });

  it('gives the time since start from a status', () => {
    const stats = [4100, 0, -110, -60].flatMap((n) => [n & 0xff, (n >> 8) & 0xff]);
    const frame = [0x87, 0, ...keyBytes.slice(0, 6), ...stats, ...u32(1), ...u32(2), ...u32(3)];
    // An older one may end after the time since start.
    expect(readAnswer(Uint8Array.from([...frame, ...u32(86_400), ...u32(0)]))).toEqual({
      kind: 'status',
      from: KEY.slice(0, 12),
      upSeconds: 86_400,
      health: null,
    });
  });

  it('gives how the repeater fares, from the whole of its stats (MESH-154)', () => {
    const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
    const stats = [
      ...u16(4100),
      ...u16(2),
      ...u16(-95),
      ...u16(-60),
      ...u32(900),
      ...u32(400),
      ...u32(9000),
      ...u32(86_400),
      ...u32(300),
      ...u32(100),
      ...u32(500),
      ...u32(400),
      ...u16(1),
      ...u16(26),
      ...u16(5),
      ...u16(260),
      ...u32(20_000),
      ...u32(3),
    ];
    const answer = readAnswer(Uint8Array.from([0x87, 0, ...keyBytes.slice(0, 6), ...stats]));
    const health = answer.kind === 'status' ? answer.health : null;
    expect(health).toEqual({
      queued: 2,
      noiseFloor: -95,
      lastRssi: -60,
      sentSeconds: 9000,
      floodsSent: 300,
      directSent: 100,
      floodsHeard: 500,
      directHeard: 400,
      errors: 1,
      lastSnr: 6.5,
      directDuplicates: 5,
      floodDuplicates: 260,
      heardSeconds: 20_000,
    });
  });

  it('gives a command’s reply, and how well it was heard', () => {
    const head = (snr: number) => [16, snr & 0xff, 0, 0, ...keyBytes.slice(0, 6)];
    const reply = Uint8Array.from([...head(-38), 0xff, 1, ...u32(5), ...utf8('k3|> v1.18.0')]);
    expect(readAnswer(reply)).toEqual({
      kind: 'message',
      from: KEY.slice(0, 12),
      isCommand: true,
      text: 'k3|> v1.18.0',
      snr: -9.5,
      hops: null,
    });
    // By flood over three hops of two bytes each (MESH-150).
    const flooded = Uint8Array.from([...head(8), 0x43, 1, ...u32(5), ...utf8('> 0')]);
    expect(readAnswer(flooded)).toMatchObject({ hops: 3 });
    const signed = [...head(20), 2, 2, ...u32(5), 1, 2, 3, 4, ...utf8('hei')];
    expect(readAnswer(Uint8Array.from(signed))).toMatchObject({ isCommand: false, text: 'hei' });
  });

  it('gives the battery in millivolts', () => {
    expect(readAnswer(Uint8Array.from([12, 0x50, 0x0f, ...u32(0), ...u32(0)]))).toEqual({
      kind: 'battery',
      millivolts: 3920,
    });
  });

  it('cut short, or unknown, is waited for by nothing', () => {
    expect(readAnswer(Uint8Array.of(3, 1, 2))).toEqual({ kind: 'other', code: 3 });
    expect(readAnswer(Uint8Array.of(0x85, 1))).toEqual({ kind: 'other', code: 0x85 });
    expect(readAnswer(Uint8Array.of(0x88))).toEqual({ kind: 'other', code: 0x88 });
    expect(readAnswer(new Uint8Array())).toEqual({ kind: 'other', code: -1 });
  });
});

describe('the path', () => {
  const path = Uint8Array.from({ length: 64 }, (_, i) => i);

  it('is the hops’ hashes of 1, 2 or 3 bytes (MESH-22)', () => {
    expect(pathOf(0, path)).toEqual([]);
    expect(pathOf(2, path)).toEqual(['00', '01']);
    expect(pathOf(0x42, path)).toEqual(['0001', '0203']);
    expect(pathOf(0x83, path)).toEqual(['000102', '030405', '060708']);
  });

  it('is unknown at 0xFF, at hashes of 4 bytes, and beyond the path (MESH-22)', () => {
    expect(pathOf(0xff, path)).toBe('unknown');
    expect(pathOf(0xc1, path)).toBe('unknown');
    expect(pathOf(0x80 | 22, path)).toBe('unknown');
    expect(pathOf(0x80 | 21, path)).toHaveLength(21);
  });

  it('names every contact a hop matches, and guesses none (MESH-23)', () => {
    const contact = (key: string, name: string): Contact => ({
      key,
      name,
      type: 2,
      path: [],
      at: null,
      heard: 0,
    });
    const contacts = [contact('ab12', 'A'), contact('ab34', 'B'), contact('cd12', 'C')];
    expect(hopNames('ab', contacts)).toEqual(['A', 'B']);
    expect(hopNames('ab34', contacts)).toEqual(['B']);
    expect(hopNames('ef', contacts)).toEqual([]);
  });
});

describe('a command’s tag', () => {
  it('is two of 0-9a-z, none again within 1296, from a random start (MESH-41)', () => {
    const tags = new Tags(() => 0.5);
    const first = tags.next();
    expect(first).toBe('i0');
    const seen = new Set([first]);
    for (let i = 1; i < 1296; i++) seen.add(tags.next());
    expect(seen.size).toBe(1296);
    expect([...seen].every((tag) => /^[0-9a-z]{2}$/.test(tag))).toBe(true);
    expect(tags.next()).toBe(first);
    expect(new Tags(() => 0).next()).toBe('00');
    expect(new Tags(() => 0.9999).next()).toBe('zz');
  });

  it('makes a reply count only when it is one its command was sent with (MESH-41, MESH-44)', () => {
    expect(replyTo('k3|> v1.18.0', ['k2', 'k3'], 'ver')).toBe('> v1.18.0');
    expect(replyTo('k1|> 869.618', ['k2', 'k3'], 'ver')).toBeNull();
    expect(replyTo('> v1.18.0', ['k3'], 'ver')).toBeNull();
  });

  it('is left off `region` and `region def`, whose replies count only as `*` or `Err` (MESH-42, MESH-43)', () => {
    expect(replyTo('*\n no F', [], 'region')).toBe('*\n no F');
    expect(replyTo('Err - empty def', [], 'region def')).toBe('Err - empty def');
    expect(replyTo('*\n no F', [], 'region def no/no-46')).toBe('*\n no F');
    expect(replyTo('> 869.618', [], 'region')).toBeNull();
    expect(replyTo('k3|*', [], 'region')).toBeNull();
    // A line typed in the console goes as typed (MESH-140): any reply without a tag is its.
    expect(replyTo('OK - reboot', [], 'reboot')).toBe('OK - reboot');
  });

  it('is carried only on a command of 157 bytes at most, with no control character (MESH-45, MESH-46)', () => {
    expect(isCarried(`set owner.info ${'x'.repeat(142)}`)).toBe(true);
    expect(isCarried(`set owner.info ${'x'.repeat(143)}`)).toBe(false);
    expect(isCarried('set owner.info a\nb')).toBe(false);
    expect(isCarried('')).toBe(false);
  });
});

describe('the battery', () => {
  it('is volts and a share from 3.0 to 4.2 V, low at 15 % (MESH-16)', () => {
    expect(batteryOf(3920)).toEqual({ volts: 3.92, percent: 77, isLow: false });
    expect(batteryOf(3180)).toEqual({ volts: 3.18, percent: 15, isLow: true });
    expect(batteryOf(4400)).toMatchObject({ percent: 100 });
    expect(batteryOf(2600)).toMatchObject({ percent: 0, isLow: true });
  });

  it('is not shown outside 2.5 to 4.5 V (MESH-16)', () => {
    expect(batteryOf(2499)).toBeNull();
    expect(batteryOf(4501)).toBeNull();
    expect(batteryOf(0)).toBeNull();
  });
});
