// The bench: a repeater and a companion on this machine's USB, kept off the air that others use.
// Everything a bench script sends goes through the guard below, whatever code made it.
import { openBytes, ports, type Bytes } from './serial';

/**
 * The bench radio: 869.475 MHz is 143 kHz below the mesh's 869.618, so neither 62.5 kHz channel
 * reaches the other. The rest is the countries' preset, so that airtime and timing are as on the
 * air. 1 dBm at the chip is the least SET-12 allows: about 13 dBm out of a Heltec V4, whose
 * amplifier gives 22 for 10 (chapter 14), and plenty across a table. The firmware is built with
 * these as its defaults, so that a board erased and flashed starts on the bench.
 */
export const BENCH = { freq: 869.475, bw: 62.5, sf: 8, cr: 8, txDbm: 1 } as const;
export const BENCH_RADIO = `${String(BENCH.freq)},${String(BENCH.bw)},${String(BENCH.sf)},${String(BENCH.cr)}`;
/** Where the mesh is, which the bench never sends on. */
const MESH_MHZ = 869.618;

const log = (text: string): void => {
  console.log(`bench: ${text}`);
};

/**
 * A repeater's command as the bench lets it go: the radio and power are the bench's, power saving
 * is never turned on (an ESP32 may then need its reset button), and `tempradio` is refused.
 */
export function guardCommand(command: string): string {
  // A command over the mesh may carry a two-character tag and a separator (MESH-41).
  const tagged = /^\S\S[ |]/.test(command) && !/^(set|get) /.test(command);
  const head = tagged ? command.slice(0, 3) : '';
  const text = tagged ? command.slice(3) : command;
  let safe = text;
  if (text.startsWith('set radio ')) safe = `set radio ${BENCH_RADIO}`;
  else if (/^set tx /.test(text)) safe = `set tx ${String(BENCH.txDbm)}`;
  else if (text.startsWith('powersaving on')) safe = 'powersaving';
  else if (text.startsWith('tempradio')) throw new Error(`bench refuses: ${text}`);
  if (safe !== text) log(`"${text}" sent as "${safe}"`);
  return head + safe;
}

const CMD_SEND_TXT = 2;
const CMD_SET_RADIO = 11;
const CMD_SET_TX = 12;
const TEXT_AT = 13;

const u32 = (n: number): number[] => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, n >>> 24];

/** The companion's radio frames, as the bench has them. */
export const benchRadioFrame = (): Uint8Array =>
  Uint8Array.from([
    CMD_SET_RADIO,
    ...u32(BENCH.freq * 1000),
    ...u32(BENCH.bw * 1000),
    BENCH.sf,
    BENCH.cr,
    0,
  ]);
export const benchTxFrame = (): Uint8Array => Uint8Array.of(CMD_SET_TX, BENCH.txDbm);

/** A companion's frame as the bench lets it go: its own radio, and commands it carries guarded. */
export function guardFrame(frame: Uint8Array): Uint8Array {
  if (frame[0] === CMD_SET_RADIO) {
    log('the companion’s radio set to the bench’s');
    return benchRadioFrame();
  }
  if (frame[0] === CMD_SET_TX) return benchTxFrame();
  if (frame[0] === CMD_SEND_TXT && frame[1] === 1) {
    const text = new TextDecoder().decode(frame.subarray(TEXT_AT));
    const safe = guardCommand(text);
    if (safe !== text) {
      return Uint8Array.from([...frame.subarray(0, TEXT_AT), ...new TextEncoder().encode(safe)]);
    }
  }
  return frame;
}

/** The repeater's console as text, every line guarded (the site's `Port`). */
export function guardedPort(bytes: Bytes): {
  write: (bytes: Uint8Array) => Promise<void>;
  listen: (heard: (text: string | null) => void) => void;
} {
  const decoder = new TextDecoder();
  return {
    write: async (written) => {
      const text = new TextDecoder().decode(written);
      const lines = text.split('\r');
      const safe = lines.map((line) => (line === '' ? line : guardCommand(line))).join('\r');
      await bytes.write(new TextEncoder().encode(safe));
    },
    listen: (heard) => {
      bytes.listen((piece) => {
        heard(piece === null ? null : decoder.decode(piece, { stream: true }));
      });
    },
  };
}

/** The companion's frames over USB, `<` and `>` with a two-byte length, every frame guarded. */
export function guardedLink(bytes: Bytes): {
  write: (frame: Uint8Array) => Promise<void>;
  listen: (heard: (frame: Uint8Array | null) => void) => void;
} {
  let held: number[] = [];
  const listeners: ((frame: Uint8Array | null) => void)[] = [];
  bytes.listen((piece) => {
    if (piece === null) {
      for (const heard of listeners) heard(null);
      return;
    }
    held.push(...piece);
    for (;;) {
      const start = held.indexOf(0x3e);
      if (start < 0) {
        held = [];
        return;
      }
      if (held.length < start + 3) return;
      const length = (held[start + 1] ?? 0) | ((held[start + 2] ?? 0) << 8);
      if (held.length < start + 3 + length) return;
      const frame = Uint8Array.from(held.slice(start + 3, start + 3 + length));
      held = held.slice(start + 3 + length);
      for (const heard of listeners) heard(frame);
    }
  });
  return {
    write: async (frame) => {
      const safe = guardFrame(frame);
      await bytes.write(Uint8Array.from([0x3c, safe.length & 0xff, safe.length >> 8, ...safe]));
    },
    listen: (heard) => {
      listeners.push(heard);
    },
  };
}

/**
 * After a port opens, before anything is sent: an ESP32-S3's own USB holds back what it prints
 * until then, and gives it to whoever opens the port next.
 */
export const SETTLE_MS = 2500;

export const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** One console command and its reply, after `  -> `; null if none came in `ms`. */
export async function say(
  port: ReturnType<typeof guardedPort>,
  heard: { text: string },
  command: string,
  ms = 3000,
): Promise<string | null> {
  heard.text = '';
  await port.write(new TextEncoder().encode(`${command}\r`));
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const at = heard.text.indexOf('-> ');
    const line = at >= 0 ? heard.text.slice(at + 3) : '';
    if (line.includes('\n') || line.includes('\r')) return line.split(/[\r\n]/)[0]?.trim() ?? null;
    await wait(20);
  }
  return null;
}

/** The two devices, found by asking each (`probe.ts`), or by `BENCH_REPEATER` and `BENCH_COMPANION`. */
export async function findDevices(): Promise<{ repeater: string; companion: string }> {
  const { probe } = await import('./probe');
  let repeater = process.env.BENCH_REPEATER;
  let companion = process.env.BENCH_COMPANION;
  if (!repeater || !companion) {
    for (const path of ports()) {
      const { kind } = await probe(path);
      if (kind === 'repeater') repeater ??= path;
      if (kind === 'companion') companion ??= path;
    }
  }
  if (!repeater || !companion)
    throw new Error(`not both found: ${String(repeater)}, ${String(companion)}`);
  return { repeater, companion };
}

/** A radio read back, in MHz: the bench's, and its channel clear of the mesh's. */
export function isBench(freq: number): boolean {
  return Math.abs(freq - BENCH.freq) < 0.001 && Math.abs(freq - MESH_MHZ) > BENCH.bw / 1000;
}

export { openBytes };
