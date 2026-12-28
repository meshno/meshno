import { describe, expect, it } from 'vitest';
import { COPY_FOR, hasAdvertLoc, isAtLeast, NEWEST, readVersion } from './firmware';

describe('a version', () => {
  it('is MeshCore’s as it says (USB-17)', () => {
    expect(readVersion('v1.18.0 (Build: 15 Oct 2026)')).toEqual({
      shown: 'v1.18.0',
      isEasySkyMesh: false,
      release: [1, 18, 0],
    });
    expect(readVersion('v1.15.0 (Build: x)')?.release).toEqual([1, 15, 0]);
    expect(readVersion('v1.14.1-abc (Build: x)')?.release).toEqual([1, 14, 1]);
  });

  it('newer than any known is the newest known (USB-18)', () => {
    expect(readVersion('v1.20.2 (Build: x)')).toEqual({
      shown: 'v1.20.2',
      isEasySkyMesh: false,
      release: [1, 19, 0],
    });
    expect(readVersion('v2.0.0')?.release).toEqual([1, 19, 0]);
  });

  it('of EasySkyMesh is the MeshCore release it is built on, never its number (USB-19, FW-06)', () => {
    expect(readVersion('PowerSaving17.1.6 (Build: 7 Oct 2026)')).toEqual({
      shown: 'PowerSaving17.1.6',
      isEasySkyMesh: true,
      release: [1, 17, 1],
    });
    expect(readVersion('PowerSaving17 (Build: x)')?.release).toEqual([1, 16, 0]);
    expect(readVersion('PowerSaving16.1.3 (Build: x)')?.release).toEqual([1, 16, 0]);
    expect(readVersion('PowerSaving16 (Build: x)')?.release).toEqual([1, 16, 0]);
    expect(readVersion('PowerSaving15.0.1 (Build: x)')?.release).toEqual([1, 15, 0]);
    expect(readVersion('PowerSaving18.0.2 (Build: x)')?.release).toEqual([1, 18, 0]);
    expect(readVersion('PowerSaving19 (Build: x)')?.release).toEqual([1, 19, 0]);
  });

  it('of EasySkyMesh before 15 is old, after 19 the newest, and between unknown (FW-07)', () => {
    expect(readVersion('PowerSaving14.1.1 (Build: x)')?.release).toBe('old');
    expect(readVersion('PowerSaving20 (Build: x)')?.release).toEqual([1, 19, 0]);
    expect(readVersion('PowerSaving19.1')?.release).toEqual([1, 19, 0]);
    expect(readVersion('PowerSaving18.1 (Build: x)')?.release).toBe('unknown');
    expect(readVersion('PowerSaving17.2.0 (Build: x)')?.release).toBe('unknown');
    expect(readVersion('PowerSaving15.1')?.release).toBe('unknown');
  });

  it('is not one otherwise (USB-15)', () => {
    for (const reply of [
      '',
      'Unknown command',
      'OK',
      '1.18.0',
      'v1.18',
      'PowerSavingX',
      'v1.18.0x',
    ]) {
      expect(readVersion(reply)).toBeNull();
    }
  });

  it('has `set advert.loc` from 1.19 (SET-58)', () => {
    expect(hasAdvertLoc([1, 19, 0])).toBe(true);
    expect(hasAdvertLoc([1, 18, 0])).toBe(false);
    expect(hasAdvertLoc('unknown')).toBe(false);
  });

  it('offers the copied commands for every release, each once, newest first (CMD-09)', () => {
    expect(COPY_FOR[0]).toMatchObject({ from: NEWEST, to: null });
    for (const [i, { from, to }] of COPY_FOR.entries()) {
      const newer = COPY_FOR[i - 1];
      if (!newer || !to) continue;
      expect(isAtLeast(to, from)).toBe(true);
      expect(isAtLeast(to, newer.from)).toBe(false);
    }
  });

  it('is compared by its numbers', () => {
    expect(isAtLeast([1, 16, 0], [1, 16, 0])).toBe(true);
    expect(isAtLeast([1, 15, 9], [1, 16, 0])).toBe(false);
    expect(isAtLeast([1, 17, 0], [1, 16, 5])).toBe(true);
  });
});
