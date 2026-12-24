import { describe, expect, it } from 'vitest';
import { square } from '../../test/invented';
import { holds, kmToArea, kmToBox, kmToPoint, makeArea, nearestOn } from './geo';

const degree = 111.195;

describe('distances (ZONE-08)', () => {
  it('to a point is the great circle', () => {
    expect(kmToPoint({ lat: 0, lon: 0 }, [0, 1])).toBeCloseTo(degree, 3);
    expect(kmToPoint({ lat: 0, lon: 0 }, [180, 0])).toBeCloseTo(Math.PI * 6371.0088, 6);
    expect(kmToPoint({ lat: 0, lon: 179.5 }, [-179.5, 0])).toBeCloseTo(degree, 3);
    expect(kmToPoint({ lat: 60, lon: 5 }, [5, 60])).toBe(0);
  });

  it('to an area is to the nearest edge, longitude scaled by the latitude of the place', () => {
    const area = makeArea(square(1, 59, 2, 61));
    expect(kmToArea({ lat: 60, lon: 0 }, area)).toBeCloseTo(degree / 2, 3);
    expect(kmToArea({ lat: 62, lon: 1.5 }, area)).toBeCloseTo(degree, 3);
    expect(kmToArea({ lat: 60, lon: 1.5 }, area)).toBe(0);
  });

  it('to an area further away than the limit is Infinity', () => {
    const area = makeArea(square(1, 0, 2, 1));
    expect(kmToArea({ lat: 0.5, lon: 0 }, area, 111)).toBe(Infinity);
    expect(kmToArea({ lat: 0.5, lon: 0 }, area, 112)).toBeCloseTo(
      Math.cos((0.5 * Math.PI) / 180) * degree,
      3,
    );
  });

  it('to the edge of a hole from within it', () => {
    const [outer] = square(0, 0, 4, 4).flat();
    const [hole] = square(1, 1, 3, 3).flat();
    if (!outer || !hole) throw new Error('no rings');
    const area = makeArea([[outer, hole]]);
    expect(holds(area, { lat: 2, lon: 1.5 })).toBe(false);
    expect(kmToArea({ lat: 2, lon: 1.5 }, area)).toBeCloseTo(
      0.5 * Math.cos((2 * Math.PI) / 180) * degree,
      3,
    );
    expect(holds(area, { lat: 0.5, lon: 2 })).toBe(true);
  });

  it('to a box', () => {
    expect(kmToBox({ lat: 0, lon: 0 }, [1, -1, 2, 1])).toBeCloseTo(degree, 3);
    expect(kmToBox({ lat: 0, lon: 1.5 }, [1, -1, 2, 1])).toBe(0);
    expect(kmToBox({ lat: 60, lon: 0 }, [1, 59, 2, 61])).toBeCloseTo(degree / 2, 3);
  });
});

describe('longitude 180 (ZONE-07)', () => {
  it.each([
    ['past 180', square(179, -1, 181, 1)],
    ['past -180', square(-181, -1, -179, 1)],
  ])('an area %s holds places on both sides', (_, polygons) => {
    const area = makeArea(polygons);
    expect(holds(area, { lat: 0, lon: 179.5 })).toBe(true);
    expect(holds(area, { lat: 0, lon: -179.5 })).toBe(true);
    expect(holds(area, { lat: 0, lon: -178.5 })).toBe(false);
    expect(kmToArea({ lat: 0, lon: -178 }, area)).toBeCloseTo(degree, 3);
    expect(kmToArea({ lat: 0, lon: 178 }, area)).toBeCloseTo(degree, 3);
  });
});

it('a place on a shared border is in one of the two areas', () => {
  const west = makeArea(square(0, 0, 1, 1));
  const east = makeArea(square(1, 0, 2, 1));
  const place = { lat: 0.5, lon: 1 };
  expect([holds(west, place), holds(east, place)].filter(Boolean)).toHaveLength(1);
});

describe('where an area begins (MAP-24)', () => {
  it('is the nearest point of its edge, on an edge or at a corner', () => {
    const area = makeArea([
      [
        [
          [10, 60],
          [11, 60],
          [11, 61],
          [10, 61],
          [10, 60],
        ],
      ],
    ]);
    expect(nearestOn({ lat: 60.5, lon: 9 }, area)).toEqual([10, 60.5]);
    const [lon, lat] = nearestOn({ lat: 59, lon: 12 }, area) ?? [];
    expect([lon, lat]).toEqual([11, 60]);
  });
});
