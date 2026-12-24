import { expect, it } from 'vitest';
import { Air } from './air';

it('is busy at who sends and at those who hear it, for the part of the time', () => {
  // 0 is heard by 1 alone.
  const air = new Air(3, (index) => (index === 0 ? [1] : []));
  for (let at = 0; at < 600_000; at += 1000) {
    air.change(0, true, at);
    air.change(0, false, at + 250);
  }
  expect(air.busy(0, 600_000)).toBeCloseTo(0.25, 1);
  expect(air.busy(1, 600_000)).toBeCloseTo(0.25, 1);
  expect(air.own(0, 600_000)).toBeCloseTo(0.25, 1);
  expect(air.own(1, 600_000)).toBe(0);
  expect(air.busy(2, 600_000)).toBe(0);
  // Then it cools: after a minute to about a third, after five to next to nothing.
  expect(air.busy(1, 660_000)).toBeCloseTo(0.25 / Math.E, 2);
  expect(air.busy(1, 900_000)).toBeLessThan(0.01);
});

it('counts two at once as busy once, and is right from the first moment', () => {
  const air = new Air(3, () => [2]);
  air.change(0, true, 0);
  air.change(1, true, 0);
  air.change(0, false, 1000);
  expect(air.busy(2, 2000)).toBeCloseTo(1);
  air.change(1, false, 2000);
  expect(air.busy(2, 4000)).toBeCloseTo(0.5, 1);
});
