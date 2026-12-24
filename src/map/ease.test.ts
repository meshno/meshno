import { describe, expect, it } from 'vitest';
import { bezier, SITE_EASE } from './ease';

describe('the site’s curve (UI-15)', () => {
  it('runs from 0 to 1, fast at first and slowing', () => {
    expect(SITE_EASE(0)).toBe(0);
    expect(SITE_EASE(1)).toBe(1);
    expect(SITE_EASE(0.2)).toBeGreaterThan(0.5);
    expect(SITE_EASE(0.5)).toBeGreaterThan(0.9);
  });

  it('is a straight line for a linear curve', () => {
    const line = bezier(0, 0, 1, 1);
    expect(line(0.25)).toBeCloseTo(0.25, 3);
    expect(line(0.75)).toBeCloseTo(0.75, 3);
  });
});
