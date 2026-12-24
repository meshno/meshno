// A serial port on this machine, as the site's own code takes one (`Bytes`, `Port`, `Link`).
// macOS sets a port's speed only while it is open, so `stty` runs on the port once it is.
import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readSync, writeSync } from 'node:fs';
import { constants } from 'node:fs';

export interface Bytes {
  write: (bytes: Uint8Array) => Promise<void>;
  listen: (heard: (bytes: Uint8Array | null) => void) => void;
  close: () => Promise<void>;
}

export function openBytes(path: string, baud = 115200): Bytes {
  const fd = openSync(path, constants.O_RDWR | constants.O_NOCTTY | constants.O_NONBLOCK);
  execFileSync('stty', ['-f', path, String(baud), 'raw', '-echo', 'clocal', '-hupcl']);
  const listeners: ((bytes: Uint8Array | null) => void)[] = [];
  const buffer = Buffer.alloc(4096);
  let isOpen = true;
  const poll = setInterval(() => {
    if (!isOpen) return;
    for (;;) {
      let count: number;
      try {
        count = readSync(fd, buffer, 0, buffer.length, null);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EAGAIN') return;
        isOpen = false;
        clearInterval(poll);
        for (const heard of listeners) heard(null);
        return;
      }
      if (count === 0) return;
      const bytes = Uint8Array.from(buffer.subarray(0, count));
      for (const heard of listeners) heard(bytes);
    }
  }, 5);
  return {
    write: async (bytes) => {
      if (!isOpen) throw new Error('closed');
      let at = 0;
      while (at < bytes.length) {
        try {
          at += writeSync(fd, bytes, at);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EAGAIN') throw error;
          await new Promise((resolve) => setTimeout(resolve, 2));
        }
      }
    },
    listen: (heard) => {
      listeners.push(heard);
    },
    close: () => {
      isOpen = false;
      clearInterval(poll);
      closeSync(fd);
      return Promise.resolve();
    },
  };
}

export const ports = (): string[] => {
  const listed = execFileSync('sh', ['-c', 'ls /dev/cu.usb* 2>/dev/null || true']).toString();
  return listed.split('\n').filter((line) => line !== '');
};
