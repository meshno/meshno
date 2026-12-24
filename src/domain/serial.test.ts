import { describe, expect, it } from 'vitest';
import { encode, Replies } from './serial';

const text = (bytes: Uint8Array | null): string | null =>
  bytes === null ? null : new TextDecoder().decode(bytes);

describe('a command', () => {
  it('is its UTF-8 bytes and one carriage return (USB-07)', () => {
    expect(text(encode('set name Bergenhus Bryggen'))).toBe('set name Bergenhus Bryggen\r');
    expect(encode('set name Ålesund')?.length).toBe('set name Ålesund'.length + 2);
  });

  it('is at most 158 bytes without the carriage return (USB-08)', () => {
    expect(encode(`set owner.info ${'x'.repeat(143)}`)?.length).toBe(159);
    expect(encode(`set owner.info ${'x'.repeat(144)}`)).toBeNull();
    expect(encode(`set owner.info ${'ø'.repeat(72)}`)).toBeNull();
  });

  it('never holds a control character, nor is empty (USB-09)', () => {
    expect(encode('set owner.info a\rreboot')).toBeNull();
    expect(encode('set owner.info a\nb')).toBeNull();
    expect(encode('set owner.info a\tb')).toBeNull();
    expect(encode('')).toBeNull();
  });
});

describe('a reply', () => {
  const awaiting = (command: string): Replies => {
    const replies = new Replies();
    replies.await(command);
    return replies;
  };

  it('follows its echo, and is whole at the carriage return with line feed (USB-11, USB-12)', () => {
    const replies = awaiting('get role');
    expect(replies.read('get role\r\n')).toBeNull();
    expect(replies.read('  -> > repeater\r\n')).toBe('> repeater');
  });

  it('may come a character at a time, after a long silence', () => {
    const replies = awaiting('ver');
    const found: (string | null)[] = [];
    for (const one of 'ver\r\n  -> v1.18.0 (Build: 15 Oct 2026)\r\n') found.push(replies.read(one));
    expect(found.filter((one) => one !== null)).toEqual(['v1.18.0 (Build: 15 Oct 2026)']);
    expect(found.at(-1)).toBe('v1.18.0 (Build: 15 Oct 2026)');
  });

  it('is not ended by a line feed alone (USB-12, RegionMap.cpp:293-297)', () => {
    const replies = awaiting('region');
    expect(replies.read('region\r\n  -> *\n no F\n  vestland F\n')).toBeNull();
    expect(replies.read('\r\n')).toBe('*\n no F\n  vestland F\n');
  });

  it('keeps the space that begins it, after the one that follows ->', () => {
    const replies = awaiting('region default');
    expect(replies.read('region default\r\n  ->  default scope is <null>\r\n')).toBe(
      ' default scope is <null>',
    );
  });

  it('is only a line that starts with two spaces and ->; other output is ignored (USB-11)', () => {
    const replies = awaiting('set owner.info a -> b');
    expect(replies.read('Starting...\r\nset owner.info a -> b\r\n')).toBeNull();
    expect(replies.read('radio log -> 3\r\n')).toBeNull();
    expect(replies.read('  -> OK\r\n')).toBe('OK');
  });

  it('is not one before its echo, nor after another echo', () => {
    const replies = awaiting('board');
    expect(replies.read('  -> OK\r\n')).toBeNull();
    expect(replies.read('ver\r\n')).toBeNull();
    expect(replies.read('xboard\r\n  -> v1.18.0\r\n')).toBeNull();
    expect(replies.read('board\r\n  -> Heltec V4 OLED\r\n')).toBe('Heltec V4 OLED');
  });

  it('needs its echo alone on its line, but after other output on lines of its own', () => {
    const replies = awaiting('board');
    expect(replies.read('log\nboard\r\n  -> Heltec V4 OLED\r\n')).toBe('Heltec V4 OLED');
  });

  it('is read once; what follows is not its', () => {
    const replies = awaiting('board');
    expect(replies.read('board\r\n  -> Heltec V4 OLED\r\n  -> other\r\n')).toBe('Heltec V4 OLED');
    expect(replies.read('board\r\n  -> again\r\n')).toBeNull();
  });
});
