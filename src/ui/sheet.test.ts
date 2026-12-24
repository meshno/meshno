import { describe, expect, it } from 'vitest';
import { held, settle, speedOf } from './sheet';

const HEIGHTS = [470, 797];

describe('a sheet let go of (UI-03)', () => {
  it('settles on the nearest height when it is let go slowly', () => {
    expect(settle(600, 0, HEIGHTS)).toBe(470);
    expect(settle(650, 0, HEIGHTS)).toBe(797);
  });

  it('is carried by a flick past the nearest', () => {
    expect(settle(500, 2, HEIGHTS)).toBe(797);
    expect(settle(760, -2, HEIGHTS)).toBe(470);
  });

  it('holds back past its ends', () => {
    expect(held(600, 470, 797)).toBe(600);
    expect(held(897, 470, 797)).toBe(827);
    expect(held(370, 470, 797)).toBe(440);
  });

  it('knows the speed from the last tenth of a second', () => {
    const points = [
      { y: 500, at: 0 },
      { y: 480, at: 100 },
      { y: 400, at: 150 },
      { y: 300, at: 200 },
    ];
    expect(speedOf(points, 200)).toBe(1.8);
    expect(speedOf(points, 600)).toBe(0); // Held still before it was let go.
    expect(speedOf([{ y: 300, at: 0 }], 0)).toBe(0);
    expect(speedOf([], 0)).toBe(0);
    // Events further apart than a tenth of a second on a slow page: the last two still count.
    const slow = [
      { y: 500, at: 0 },
      { y: 470, at: 150 },
      { y: 440, at: 300 },
    ];
    expect(speedOf(slow, 305)).toBeCloseTo(0.2, 5);
    expect(speedOf(slow, 500)).toBe(0);
  });
});
