import { describe, expect, it, vi } from 'vitest';
import { BENCH, guardCommand, guardFrame, isBench } from './bench';

vi.spyOn(console, 'log').mockImplementation(() => undefined);

const text = (frame: Uint8Array): string => new TextDecoder().decode(frame.subarray(13));
const command = (body: string): Uint8Array =>
  Uint8Array.from([2, 1, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, ...new TextEncoder().encode(body)]);

describe('the bench guard', () => {
  it('keeps the repeater on the bench radio and power', () => {
    expect(guardCommand('set radio 869.618,62.5,8,8')).toBe('set radio 869.475,62.5,8,8');
    expect(guardCommand('set tx 22')).toBe(`set tx ${String(BENCH.txDbm)}`);
    expect(guardCommand('get radio')).toBe('get radio');
    expect(guardCommand('set name NO-5003 Fløyen')).toBe('set name NO-5003 Fløyen');
  });

  it('never turns power saving on, and refuses a temporary radio', () => {
    expect(guardCommand('powersaving on')).toBe('powersaving');
    expect(guardCommand('powersaving off')).toBe('powersaving off');
    expect(() => guardCommand('tempradio 869.618,62.5,8,8,10')).toThrow();
  });

  it('guards commands carried over the mesh, with their tag', () => {
    expect(text(guardFrame(command('ab|set radio 869.618,62.5,8,8')))).toBe(
      'ab|set radio 869.475,62.5,8,8',
    );
    expect(text(guardFrame(command('powersaving on')))).toBe('powersaving');
    expect(text(guardFrame(command('get tx')))).toBe('get tx');
  });

  it('sets the companion’s own radio and power to the bench’s', () => {
    const asked = Uint8Array.from([11, 0x68, 0x44, 0x0d, 0, 0x24, 0xf4, 0, 0, 8, 8]);
    const sent = guardFrame(asked);
    const view = new DataView(sent.buffer);
    expect(view.getUint32(1, true)).toBe(BENCH.freq * 1000);
    expect(guardFrame(Uint8Array.of(12, 22))).toEqual(Uint8Array.of(12, BENCH.txDbm));
  });

  it('knows the bench from the mesh', () => {
    expect(isBench(869.4749755)).toBe(true);
    expect(isBench(869.618)).toBe(false);
  });
});
