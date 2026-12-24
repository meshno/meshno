import { describe, expect, it } from 'vitest';
import { secondsLeft } from './progress';

describe('the time left (MESH-69)', () => {
  it('is the mean time of the answered ones for those left, rounded as it is said', () => {
    expect(secondsLeft([], 5)).toBeNull();
    expect(secondsLeft([1000, 1000], 0)).toBeNull();
    expect(secondsLeft([1200, 800], 6)).toBe(6);
    expect(secondsLeft([4000], 9)).toBe(35);
    expect(secondsLeft([4000], 20)).toBe(80);
    expect(secondsLeft([100], 1)).toBe(1);
  });
});
