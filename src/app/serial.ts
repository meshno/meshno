// The browser's serial port (Web Serial): a new repeater's (chapter 06, steps 1 and 7), or a
// companion's (chapter 07).
import { BAUD } from '../domain/serial';
import type { Port } from './usb';

/** The part of Web Serial that is used; TypeScript's DOM types do not have it. */
interface SerialPort {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface Serial {
  requestPort(): Promise<SerialPort>;
}

const serialOf = (): Serial | null => (navigator as Navigator & { serial?: Serial }).serial ?? null;

/** Whether the browser offers serial ports at all (USB-01). */
export const hasSerial = (): boolean => serialOf() !== null;

/** A port open at 115200 baud, and how to close it. */
export interface Open {
  port: Port;
  close: () => Promise<void>;
}

/** A port's bytes: each piece as it comes, null when it is lost. */
export interface Bytes {
  write: (bytes: Uint8Array) => Promise<void>;
  listen: (heard: (bytes: Uint8Array | null) => void) => void;
  close: () => Promise<void>;
}

/** The user's port, opened as text (USB-04, USB-06): `none` was chosen, or it did not open. */
export async function openPort(): Promise<Open | 'none' | 'failed'> {
  const opened = await openBytes();
  if (typeof opened === 'string') return opened;
  const decoder = new TextDecoder();
  return {
    port: {
      write: opened.write,
      listen: (heard) => {
        opened.listen((bytes) => {
          heard(bytes === null ? null : decoder.decode(bytes, { stream: true }));
        });
      },
    },
    close: opened.close,
  };
}

/** The user's port at 115200 baud, as bytes: a repeater's (USB-06) or a companion's (`main.cpp:136`). */
/** `chosen` is told once the user has chosen a port, before it opens. */
export async function openBytes(chosen?: () => void): Promise<Bytes | 'none' | 'failed'> {
  const serial = serialOf();
  if (!serial) return 'failed';
  let port: SerialPort;
  try {
    port = await serial.requestPort();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return 'none';
    return 'failed';
  }
  chosen?.();
  try {
    await port.open({ baudRate: BAUD });
  } catch {
    return 'failed';
  }
  const { readable, writable } = port;
  if (!readable || !writable) {
    await port.close().catch(() => undefined);
    return 'failed';
  }
  const reader = readable.getReader();
  const writer = writable.getWriter();
  const ears: {
    heard: ((bytes: Uint8Array | null) => void) | null;
    /** What came before anyone listened. */
    early: (Uint8Array | null)[];
    isClosing: boolean;
  } = { heard: null, early: [], isClosing: false };
  const tell = (bytes: Uint8Array | null): void => {
    if (ears.heard) ears.heard(bytes);
    else ears.early.push(bytes);
  };
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        tell(value);
      }
    } catch {
      // The cable was pulled, or the board restarted: told as a loss below.
    }
    if (!ears.isClosing) tell(null);
  })();
  return {
    write: (bytes) => writer.write(bytes),
    listen: (listener) => {
      ears.heard = listener;
      for (const bytes of ears.early.splice(0)) listener(bytes);
    },
    close: async () => {
      ears.isClosing = true;
      // A port that is already gone cannot be closed better; each part is let go as it can be.
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
      // The last lines are flushed, but a port that died may never finish them (USB-37).
      const second = new Promise((resolve) => setTimeout(resolve, 1000));
      await Promise.race([writer.close().catch(() => undefined), second]);
      writer.releaseLock();
      await port.close().catch(() => undefined);
    },
  };
}
