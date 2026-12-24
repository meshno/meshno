import { describe, expect, test } from 'vitest';
import dk from '../../countries/dk.json';
import { decodeAreas } from '../../src/domain/areas.ts';
import { holds, kmToPoint, makeArea, type Position } from '../../src/domain/geo.ts';
import { SEA } from './build.ts';
import { besideOf, encodeDrawn, postcodeZones } from './dk-meshguide.ts';
import { nearestEdges, type Address } from './dk-postcodes.ts';
import { areasOf } from './dk-sources.ts';
import { BESIDE_KM, kommuneEdges, kommuneOf, layDenmark, regionByKommune } from './dk.ts';
import { disagreeing, LAND, WATER, type OsmArea } from './osm-areas.ts';
import { Locator } from './overlay.ts';
import { keyOf, UNITS, type Edge, type Point, type Ring } from './planar.ts';

const box = (west: number, south: number, east: number, north: number): Ring => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
];
const area = (tags: Record<string, string>, ...rings: Ring[]): OsmArea => ({
  tags: new Map(Object.entries(tags)),
  shape: rings.map((ring) => [ring]),
});
const kommune = (ref: string, ...rings: Ring[]): OsmArea =>
  area({ admin_level: '7', ref, name: `K${ref} Kommune` }, ...rings);
const region = (ref: string, ...rings: Ring[]): OsmArea =>
  area({ admin_level: '4', ref, 'ISO3166-2': `DK-${ref}` }, ...rings);
const denmark = area({ admin_level: '2', 'ISO3166-1': 'DK' }, box(0, 0, 30_000, 10_000));
const island = (ring: Ring): Edge[] =>
  ring.map((b, i) => ({ a: ring.at(i - 1) ?? b, b, left: LAND, right: WATER }));

describe('kommuner', () => {
  // Two on one island, of which the sea has taken the south of one, and an island without a kommune.
  const west = kommune('101', box(2000, 2000, 5000, 8000));
  const east = kommune('102', box(5000, 1000, 8000, 8000));
  const regions = [region('1', box(0, 0, 5000, 10_000)), region('2', box(5000, 0, 30_000, 10_000))];
  const all = [west, east, ...regions, denmark];
  const coast = [
    ...island(box(2000, 2000, 8000, 8000)),
    ...island(box(20_000, 2000, 24_000, 8000)),
  ];
  const at = (edges: Edge[], x: number, y: number): string => new Locator(edges).at(x, y);

  test('have their land, and the rest of the territory is one face', () => {
    const edges = kommuneEdges(layDenmark(all, coast, []));
    expect(at(edges, 3000, 5000)).toBe('101');
    expect(at(edges, 6000, 5000)).toBe('102');
    expect(at(edges, 6000, 1500)).toBe(SEA);
    expect(at(edges, 22_000, 5000)).toBe(SEA);
    expect(at(edges, 29_000, 9000)).toBe(SEA);
    expect(at(edges, 31_000, 5000)).toBe('');
    expect(disagreeing(edges)).toEqual([]);
  });

  test('are in the region that holds them', () => {
    const laid = layDenmark(all, coast, []);
    expect(regionByKommune(laid)).toEqual(
      new Map([
        ['101', '1'],
        ['102', '2'],
      ]),
    );
  });

  test.each<[string, OsmArea[], string]>([
    ['no Denmark', [west, ...regions], 'not one Denmark'],
    ['two of them', [...all, denmark], 'not one Denmark'],
    [
      'a kommune outside',
      [...all, kommune('103', box(29_000, 2000, 31_000, 3000))],
      'a kommune is outside the territory',
    ],
  ])('%s is refused', (_, areas, words) => {
    expect(() => layDenmark(areas, coast, [])).toThrow(words);
  });

  test('one in two regioner is refused', () => {
    const across = [kommune('101', box(2000, 2000, 8000, 8000)), ...regions, denmark];
    const laid = layDenmark(across, coast, []);
    expect(() => regionByKommune(laid)).toThrow('101 is not in one region');
  });

  test('a border that crosses itself is refused, and its loop is left out where that is known', () => {
    const border: Ring = [
      [5000, 4999],
      [5002, 5001],
      [5002, 4999],
      [5000, 5001],
    ];
    const looped = [
      kommune('101', [
        ...box(2000, 2000, 5000, 8000).slice(0, 2),
        ...border,
        [5000, 8000],
        [2000, 8000],
      ]),
      kommune('102', [
        [5000, 1000],
        ...box(5000, 1000, 8000, 8000).slice(1),
        ...border.toReversed(),
      ]),
      region('1', box(0, 0, 30_000, 10_000)),
      denmark,
    ];
    const lay = (loops: Point[]) => kommuneEdges(layDenmark(looped, coast, loops));
    expect(() => lay([])).toThrow('overlap at');
    expect(disagreeing(lay([[5002, 5000]]))).toEqual([]);
  });

  test.each([
    ['Københavns Kommune', 'København'],
    ['Bornholms Regionskommune', 'Bornholm'],
    ['Assens Kommune', 'Assens'],
  ])('%s is called %s', (name, short) => {
    const tags = new Map([
      ['ref', '101'],
      ['name', name],
    ]);
    expect(kommuneOf(tags)).toEqual({ code: '101', name: short, full: name });
    expect(() => kommuneOf(new Map([['name', short]]))).toThrow('not the name of a kommune');
  });
});

const drawn = (code: string, ...rings: Ring[]) => ({
  code,
  name: code.toUpperCase(),
  shape: rings.map((ring) => [ring]),
});

describe('what meshguide.dk draws', () => {
  const square = [
    [10.1234567, 55],
    [10.2, 55],
    [10.2, 55.1],
    [10.1234567, 55],
  ];

  test('is as it is, to five decimals', () => {
    const found = areasOf({
      a: { name: 'A', geometry: { type: 'Polygon', coordinates: [square] } },
      b: { name: 'B', geometry: { type: 'MultiPolygon', coordinates: [[square]] } },
    });
    const ring: Ring = [
      [1_012_346, 5_500_000],
      [1_020_000, 5_500_000],
      [1_020_000, 5_510_000],
    ];
    expect(found).toEqual([
      { code: 'a', name: 'A', shape: [[ring]] },
      { code: 'b', name: 'B', shape: [[ring]] },
    ]);
  });

  test.each([
    ['a line', 'LineString', [square], 'a is a LineString'],
    ['a ring that is open', 'Polygon', [square.slice(0, 3)], 'a ring is open'],
  ])('%s is refused', (_, type, coordinates, words) => {
    expect(() => areasOf({ a: { name: 'A', geometry: { type, coordinates } } })).toThrow(words);
  });

  test('keeps each shape, also where they overlap, cross themselves or have nothing in common', () => {
    const bow: Ring = [
      [40_000, 0],
      [42_000, 2000],
      [42_000, 0],
      [40_000, 3000],
    ];
    const areas = [
      drawn('a', box(0, 0, 10_000, 10_000), box(20_000, 0, 21_000, 1000)),
      drawn('b', box(10_000, 0, 20_000, 10_000)),
      drawn('c', box(5000, 5000, 15_000, 15_000)),
      drawn('d', box(0, 0, 10_000, 10_000).toReversed()),
      drawn('e', bow),
    ];
    const file = encodeDrawn('level', areas);
    const decoded = decodeAreas(file).areas.get('level') ?? new Map<string, never>();
    expect([...decoded.keys()]).toEqual(['a', 'b', 'c', 'd', 'e']);
    for (const { code, shape } of areas) {
      const edgesIn = (rings: Position[][]): string[] =>
        rings
          .flatMap((ring) =>
            ring.map((b, i) =>
              [ring.at(i - 1) ?? b, b]
                .map((p) => String(keyOf([Math.round(p[0]), Math.round(p[1])])))
                .sort()
                .join(),
            ),
          )
          .sort();
      const scaled = (decoded.get(code) ?? [])
        .flat()
        .map((ring: Position[]) => ring.map(([x, y]): Position => [x * UNITS, y * UNITS]));
      expect(edgesIn(scaled)).toEqual(
        edgesIn(shape.flat().map((ring) => ring.map(([x, y]) => [x, y]))),
      );
    }
    const used = Object.values(file.areas.level ?? {}).flat(3);
    expect(new Set(used).size).toBe(used.length);
    expect(file.arcs.length).toBeLessThan(used.length);
  });
});

describe('the layers of postcodes', () => {
  // 1 km is about 899 units of latitude.
  const postcodes = [
    drawn('dk5000', box(0, 0, 1000, 1000)),
    drawn('dk5230', box(0, 2798, 1000, 4000)),
    drawn('dk5240', box(0, 4000, 1000, 5000)),
    drawn('dk5900', box(0, 90_000, 1000, 91_000)),
  ];
  const zones = postcodeZones(postcodes, BESIDE_KM);

  test('are the first one to four digits', () => {
    expect(zones.postnr1).toEqual([{ code: 'dk5', name: 'dk5' }]);
    expect(zones.postnr2?.map(({ code }) => code)).toEqual(['dk50', 'dk52', 'dk59']);
    expect(zones.postnr4).toHaveLength(4);
    expect(zones.postomrade?.[1]).toMatchObject({
      code: 'dk5230',
      name: 'DK5230',
      in: { postnr1: ['dk5'], postnr2: ['dk52'], postnr3: ['dk523'], postnr4: ['dk5230'] },
    });
    expect(() => postcodeZones([drawn('dk-fyn')], BESIDE_KM)).toThrow('not a postcode: dk-fyn');
  });

  test('are as far from a corner as from a side, whichever is the first (CTRY-76)', () => {
    const wide = { code: 'a', name: 'a', shape: [[box(0, 0, 10_000, 1000)]] };
    const point = { code: 'b', name: 'b', shape: [[box(4900, 2000, 5100, 3000)]] };
    for (const areas of [
      [wide, point],
      [point, wide],
    ]) {
      expect(besideOf(areas, 5).get('a')?.b).toBeCloseTo(1.112, 3);
      expect(besideOf(areas, 5).get('b')?.a).toBeCloseTo(1.112, 3);
    }
  });

  test('have what is beside them, from border to border', () => {
    expect(besideOf(postcodes, 2.5).get('dk5000')).toEqual({ dk5230: 1.999 });
    expect(besideOf(postcodes, 2.5).get('dk5240')).toEqual({ dk5230: 0 });
    expect(zones.postomrade?.[0]?.beside).toEqual({ dk5230: 1.999, dk5240: 3.336 });
    expect(zones.postomrade?.[3]?.beside).toEqual({});
  });

  test('reach as far as a user may ask', () => {
    expect(dk.levels.find(({ id }) => id === 'postnr2')?.limitMax).toBe(BESIDE_KM);
  });
});

describe('the postcodes in names', () => {
  // The same numbers every time, from 0 to 1.
  const seeded = (): (() => number) => {
    let state = 1;
    return () => (state = (state * 48271) % 2147483647) / 2147483647;
  };
  const toPosition = ([x, y]: Point): Position => [x / UNITS, y / UNITS];

  test('are the nearest address, up to 2 km', () => {
    const random = seeded();
    const pick = (): Point => [
      1_000_000 + Math.floor(random() * 30_000),
      5_550_000 + Math.floor(random() * 20_000),
    ];
    const addresses = Array.from({ length: 60 }, (_, i): Address => ({
      code: String(5000 + (i % 7)),
      point: pick(),
    }));
    const edges = nearestEdges(addresses);
    expect(disagreeing(edges)).toEqual([]);
    const locator = new Locator(edges);
    for (let i = 0; i < 500; i++) {
      const [x, y] = pick();
      const [lon, lat] = toPosition([x, y]);
      const kmOf = (code: string): number =>
        Math.min(
          ...addresses
            .filter((address) => address.code === code)
            .map(({ point }) => kmToPoint({ lat, lon }, toPosition(point))),
        );
      const nearest = Math.min(...addresses.map(({ code }) => kmOf(code)));
      const found = locator.at(x + 0.5, y + 0.5);
      // Positions are rounded to 1 m, and 2 km around an address is drawn as 24 lines.
      if (found === '') expect(nearest).toBeGreaterThan(1.98);
      else expect(kmOf(found)).toBeLessThan(Math.min(nearest, 2) + 0.004);
    }
  });

  test('is all around one that is alone', () => {
    const edges = nearestEdges([{ code: '3740', point: [1_500_000, 5_530_000] }]);
    const ring = edges.flatMap(({ a }) => [toPosition(a)]);
    expect(ring).toHaveLength(24);
    const middle = { lon: 15, lat: 55.3 };
    for (const corner of ring) expect(kmToPoint(middle, corner)).toBeCloseTo(2, 2);
    expect(new Set(edges.flatMap(({ left, right }) => [left, right]))).toEqual(
      new Set(['3740', '']),
    );
  });

  test.each([3990, 4000, 4010])('is whole beside one that is %i m away', (metres) => {
    const north = Math.round(metres / 1.11195);
    const points: Point[] = [
      [1_500_000, 5_530_000],
      [1_500_000, 5_530_000 + north],
    ];
    const edges = nearestEdges(points.map((point, i) => ({ code: `374${String(i)}`, point })));
    expect(disagreeing(edges)).toEqual([]);
    const locator = new Locator(edges);
    expect(points.map(([x, y]) => locator.at(x + 0.5, y + 0.5))).toEqual(['3740', '3741']);
  });
});

test('a hand-drawn area holds what it holds at meshguide.dk', () => {
  const file = encodeDrawn('omrade', [
    drawn('dk-fyn', box(1_000_000, 5_500_000, 1_100_000, 5_560_000)),
  ]);
  const shape = decodeAreas(file).areas.get('omrade')?.get('dk-fyn') ?? [];
  expect(holds(makeArea(shape), { lat: 55.4, lon: 10.39 })).toBe(true);
  expect(holds(makeArea(shape), { lat: 55.6, lon: 10.39 })).toBe(false);
});
