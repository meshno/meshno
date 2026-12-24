import { expect, test } from 'vitest';
import { decodeAreas, joinData, type AreasFile } from './areas';
import { holds, makeArea } from './geo';

// Two squares side by side, west with a hole, and an island of its own.
const file: AreasFile = {
  arcs: [
    [1000000, 6000000, 0, 100000],
    [1000000, 6100000, -100000, 0, 0, -100000, 100000, 0],
    [1000000, 6000000, 100000, 0, 0, 100000, -100000, 0],
    [940000, 6040000, 20000, 0, 0, 20000, -20000, 0, 0, -20000],
    [-500000, 6000000, 10000, 0, 0, 10000, -10000, -10000],
  ],
  territory: [[[1, 2]]],
  areas: { part: { west: [[[0, 1], [~3]], [[4]]], east: [[[2, ~0]]] } },
};

test('arcs become rings, with a reversed arc, a hole and several polygons', () => {
  const { territory, areas } = decodeAreas(file);
  expect(areas.get('part')?.get('east')).toEqual([
    [
      [
        [10, 60],
        [11, 60],
        [11, 61],
        [10, 61],
      ],
    ],
  ]);
  const west = areas.get('part')?.get('west') ?? [];
  expect(west.map((rings) => rings.map((ring) => ring.length))).toEqual([[4, 4], [3]]);
  expect(west[0]?.[1]?.[1]).toEqual([9.4, 60.6]);
  expect(territory?.[0]?.[0]).toHaveLength(6);
});

test('areas hold what they should', () => {
  const west = makeArea(decodeAreas(file).areas.get('part')?.get('west') ?? []);
  expect(holds(west, { lat: 60.5, lon: 9.2 })).toBe(true);
  expect(holds(west, { lat: 60.5, lon: 9.5 })).toBe(false);
  expect(holds(west, { lat: 60.03, lon: -4.93 })).toBe(true);
});

test('a file without a territory has none, and a missing arc is an error', () => {
  expect(decodeAreas({ arcs: [], areas: {} }).territory).toBeUndefined();
  expect(() => decodeAreas({ arcs: [], areas: { part: { a: [[[0]]] } } })).toThrow('no arc 0');
});

test('a ring that does not meet is refused', () => {
  const moved = structuredClone(file);
  moved.arcs[0] = [1000001, 6000000, 0, 100000];
  expect(() => decodeAreas(moved)).toThrow('a ring is open');
  const short = structuredClone(file);
  short.arcs[3] = [940000, 6040000, 20000, 0, 0, 20000];
  expect(() => decodeAreas(short)).toThrow('a ring is open');
});

test('a level, or an area, that is in two files is refused', () => {
  const zones = {
    part: [
      { code: 'west', name: 'West' },
      { code: 'east', name: 'East' },
    ],
  };
  expect(() => joinData([zones, zones], [file])).toThrow('the level part is in two files');
  expect(() => joinData([zones], [file, file])).toThrow('the area of west on part is in two files');
});

test('zones are joined with their areas', () => {
  const groups = { whole: [{ code: 'all', name: 'All' }] };
  const zones = {
    part: [
      { code: 'west', name: 'West', in: { whole: ['all'] } },
      { code: 'east', name: 'East' },
    ],
  };
  const { territory, zones: joined } = joinData([groups, zones], [file, { arcs: [], areas: {} }]);
  expect(territory).toHaveLength(1);
  expect(joined.whole).toEqual(groups.whole);
  expect(joined.part?.map(({ code, area }) => [code, area?.length])).toEqual([
    ['west', 2],
    ['east', 1],
  ]);
  expect(joined.part?.[0]?.in).toEqual({ whole: ['all'] });
  expect(() => joinData([groups], [file])).toThrow('no zone west on part');
});
