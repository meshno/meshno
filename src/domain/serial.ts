// Lines to a repeater on USB, and its replies, as `examples/simple_repeater/main.cpp` reads and
// prints them at `repeater-v1.18.0` (chapter 06, "Lines" and "Replies").
import { USB_BYTES } from './plan';
import { bytesOf, hasControl } from './settings';

/** USB-06. */
export const BAUD = 115200;

/** A command's bytes with its carriage return, or null where it may not be sent (USB-07 to USB-09). */
export function encode(command: string): Uint8Array | null {
  if (command === '' || bytesOf(command) > USB_BYTES || hasControl(command)) return null;
  return new TextEncoder().encode(`${command}\r`);
}

const REPLY = '  ->';

/**
 * Finds the reply to the command awaited in what the port gives, which comes in pieces. The
 * repeater echoes a command and a carriage return, prints a line feed, and then `  -> `, the reply
 * and a carriage return with a line feed; the reply may hold line feeds of its own (USB-11, USB-12).
 */
export class Replies {
  #text = '';
  #awaited: string | null = null;
  #echoed = false;

  /** The command whose reply is wanted next; what came before is not its. */
  await(command: string): void {
    this.#awaited = command;
    this.#echoed = false;
    this.#text = '';
  }

  /** The reply, after `  -> `, once it is whole; null until then. */
  read(text: string): string | null {
    this.#text += text;
    let end: number;
    while ((end = this.#text.indexOf('\r\n')) >= 0) {
      const record = this.#text.slice(0, end);
      this.#text = this.#text.slice(end + 2);
      if (this.#awaited === null) continue;
      if (record.startsWith(REPLY)) {
        if (!this.#echoed) continue;
        this.#awaited = null;
        return record.slice(REPLY.length).replace(/^ /, '');
      }
      // The echo, alone on its line; other output between it and the reply changes nothing.
      if (record.slice(record.lastIndexOf('\n') + 1) === this.#awaited) this.#echoed = true;
    }
    return null;
  }
}
