import { describe, expect, it } from 'vitest';
import { lossOver, type Antenna, type Heights } from './terrain';

const MHZ = 869.618;
/** `km` north of 60°. */
const at = (km: number, mast = 10): Antenna => ({
  lat: 60 + km / 111.195,
  lon: 10,
  mast,
  clutter: 0,
});
const flat: Heights = () => 0;
/** A ridge 2 km wide, `km` north. */
const ridge =
  (km: number, height: number): Heights =>
  ({ lat }) =>
    Math.abs((lat - 60) * 111.195 - km) < 1 ? height : 0;

describe('what the land takes', () => {
  it('is free space between two high up', () => {
    // 32.44 + 20 log 869.618 + 20 log 10
    expect(lossOver(flat, at(0, 500), at(10, 500), MHZ)).toBeCloseTo(111.2, 1);
  });

  it('is more near the ground, and past the horizon', () => {
    const near = lossOver(flat, at(0), at(10), MHZ);
    expect(near).toBeGreaterThan(120);
    // Two at 10 m see each other for 26 km.
    const [seen, hidden] = [lossOver(flat, at(0), at(25), MHZ), lossOver(flat, at(0), at(50), MHZ)];
    expect(hidden - seen).toBeGreaterThan(20);
  });

  it('is more with a hill between, by its height, and the same both ways', () => {
    const over = (height: number): number => lossOver(ridge(7, height), at(0), at(20), MHZ);
    expect(over(100)).toBeGreaterThan(over(0) + 15);
    expect(over(400)).toBeGreaterThan(over(100) + 5);
    expect(lossOver(ridge(7, 400), at(20), at(0), MHZ)).toBeCloseTo(over(400), 6);
  });

  it('adds what stands round each antenna', () => {
    const bare = lossOver(flat, at(0), at(10), MHZ);
    expect(lossOver(flat, { ...at(0), clutter: 12 }, at(10), MHZ)).toBeCloseTo(bare + 12, 6);
  });
});
