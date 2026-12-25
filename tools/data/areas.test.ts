import { expect, test } from 'vitest';
import { decodeAreas } from '../../src/domain/areas.ts';
import { holds, makeArea } from '../../src/domain/geo.ts';
import { samplePlaces, wrongPlaces } from './accuracy.ts';
import { arcsOf, shapeOf, type Arc } from './arcs.ts';
import { areasOf, buildAreas, checkAccuracy, edgesBetween, SEA } from './build.ts';
import { Cover } from './cover.ts';
import { withoutIslets } from './islets.ts';
import { fromUtm } from './lonlat.ts';
import { inLowerCase } from './no-sources.ts';
import { Locator, overlay } from './overlay.ts';
import {
  distance,
  edgesOf,
  METRES,
  ringArea,
  type Edge,
  type Point,
  type Ring,
  type Shape,
} from './planar.ts';
import { Queue } from './queue.ts';
import { checkSame } from './record.ts';
import { simplify } from './simplify.ts';
import { isThin } from './thin.ts';
import { widenSea } from './widen.ts';

const box = (west: number, south: number, east: number, north: number): Ring => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
];

const wave = (points: number, step: number, height: number): Point[] =>
  Array.from({ length: points }, (_, i) => [i * step, i % 2 === 0 ? 0 : height]);

// Two areas side by side on the equator, with sea in the north of both.
const sides = edgesOf([
  ['west', [[box(0, 0, 10_000, 10_000)]]],
  ['east', [[box(10_000, 0, 20_000, 10_000)]]],
]);
const faceOf = ([land = '', covered]: string[]): string => (land && covered ? SEA : land);
const withSea = edgesBetween(
  overlay([sides], edgesOf([[SEA, [[box(-5000, 8000, 25_000, 15_000)]]]])),
  faceOf,
);
const edgesOfArcs = (arcs: Arc[]): Edge[] =>
  arcs.flatMap(({ points, left, right }) =>
    points.slice(1).map((b, i) => ({ a: points[i] ?? b, b, left, right })),
  );

const limits = { border: 50, coast: 200, islet: 1000 };

test('UTM becomes longitude and latitude', () => {
  const [lon, lat] = fromUtm(33, -39434.61, 6710972.25);
  expect(lon).toBeCloseTo(5.253224, 6);
  expect(lat).toBeCloseTo(60.176091, 6);
  expect(fromUtm(33, 500_000, 0)).toEqual([15, 0]);
});

test('neighbours share an edge, a spike goes, and an overlap is refused', () => {
  expect(sides).toHaveLength(7);
  expect(sides.filter(({ left, right }) => left && right)).toHaveLength(1);
  const spike: Ring = [...box(0, 0, 10, 10), [-5, 10], [0, 10]];
  expect(edgesOf([['a', [[spike]]]])).toHaveLength(4);
  const twice = ['a', 'b'].map((code): [string, Shape] => [code, [[box(0, 0, 9, 9)]]]);
  expect(() => edgesOf(twice)).toThrow('overlap');
});

test('an edge says what is on each side, whichever way its ring goes', () => {
  const locator = new Locator(edgesOf([['a', [[box(0, 0, 9, 9).toReversed(), box(3, 3, 6, 6)]]]]));
  expect([1, 4, 7, 12].map((x) => locator.at(x + 0.5, 4.5))).toEqual(['a', '', 'a', '']);
  // Level with corners.
  expect([1, 4, 7].map((x) => locator.at(x + 0.5, 3))).toEqual(['a', '', 'a']);
});

test('areas are cut where the sea begins', () => {
  const areas = areasOf(withSea);
  const square = (10_000 * METRES) ** 2;
  expect(areas.get('west')).toBeCloseTo(square * 0.8, -5);
  expect(areas.get(SEA)).toBeCloseTo(square * 0.4, -5);
  const between = withSea.filter(({ left, right }) => left === 'west' && right === 'east');
  expect(between.map(({ a, b }) => [a[1], b[1]])).toEqual([[0, 8000]]);
});

test('edges that cross at no whole position are cut until none cross', () => {
  const tilted: Ring = [
    [-3, 1],
    [20_011, 7],
    [20_003, 4999],
  ];
  const laid = overlay([sides, edgesOf([['tilted', [[tilted]]]])], []);
  const both = areasOf(edgesBetween(laid, ([a = '', b = '']) => a && b && `${a} ${b}`));
  expect(both.get('west tilted')).toBeGreaterThan(0);
  expect((both.get('west tilted') ?? 0) + (both.get('east tilted') ?? 0)).toBeCloseTo(
    ringArea(tilted),
    -7,
  );
});

test('parts of a sea that overlap are one', () => {
  const parts = [box(0, 0, 10, 10), box(8, 0, 20, 10)].flatMap((ring) =>
    edgesOf([[SEA, [[ring]]]]),
  );
  const cover = new Cover(parts);
  expect([5, 9, 15, 25].map((x) => cover.holds(x, 5))).toEqual([true, true, true, false]);
});

test('the sea is moved out beyond a limit that it ends short of, and over a seam', () => {
  const country = edgesOf([['a', [[box(0, 0, 20_000, 10_000)]]]]);
  const parts = [box(2000, 5000, 10_000, 9_990), box(10_002, 5000, 18_000, 9_990)];
  const moved = new Cover(
    widenSea(
      parts.flatMap((ring) => edgesOf([[SEA, [[ring]]]])),
      country,
    ),
  );
  expect(moved.holds(5000, 10_000)).toBe(true);
  expect(moved.holds(10_001, 7000)).toBe(true);
  expect(moved.holds(1990, 7000)).toBe(false);
  expect(moved.holds(5000, 4990)).toBe(false);
});

test('arcs are cut where three areas meet, and make the areas again', () => {
  const arcs = arcsOf(withSea);
  expect(
    arcs.filter(({ left, right }) => left && right && left !== SEA && right !== SEA),
  ).toHaveLength(1);
  const [polygon, ...others] = shapeOf(arcs, (face) => face === 'west');
  expect(others).toEqual([]);
  expect(polygon).toHaveLength(1);
});

test('a hole goes in the polygon around it', () => {
  const arcs = arcsOf(
    edgesOf([['a', [[box(0, 0, 90, 90), box(10, 10, 80, 80)], [box(20, 20, 30, 30)]]]]),
  );
  expect(shapeOf(arcs, (face) => face === 'a').map((rings) => rings.length)).toEqual([2, 1]);
});

test('points within the tolerance go, and no others', () => {
  const ring: Ring = [...wave(21, 1000, 30), [20_000, 9000], [0, 9000]];
  const arcs = arcsOf(edgesOf([['a', [[ring]]]]));
  const points = simplify(arcs, () => 50)[0]?.points ?? [];
  expect(points).toHaveLength(5);
  for (const point of ring) {
    const near = points.slice(1).map((end, i) => distance(point, points[i] ?? end, end));
    expect(Math.min(...near)).toBeLessThanOrEqual(50);
  }
});

test('a line across a bay does not swallow an islet in it', () => {
  const land: Ring = [
    [0, 0],
    [4000, 0],
    [4000, 150],
    [6000, 150],
    [6000, 0],
    [10_000, 0],
    [10_000, 9000],
    [0, 9000],
  ];
  const islet = box(4900, 40, 5100, 100);
  const arcs = arcsOf(
    edgesOf([
      ['a', [[land]]],
      ['b', [[islet]]],
    ]),
  );
  const simple = simplify(arcs, () => 400);
  const locator = new Locator(edgesOfArcs(simple));
  expect(locator.at(5000.5, 70.5)).toBe('b');
  expect(locator.at(5000.5, 130.5)).toBe('');
  expect(locator.at(5000.5, 20.5)).toBe('');
  expect(locator.at(5000.5, 200.5)).toBe('a');
  expect(simple.every(({ points }) => points.length >= 4)).toBe(true);
});

test('an islet is thin by its widest place, not its length', () => {
  const metres = (value: number): number => Math.round(value / METRES);
  expect(isThin(box(0, 0, metres(9000), metres(390)), 200)).toBe(true);
  expect(isThin(box(0, 0, metres(450), metres(450)), 200)).toBe(false);
});

test('islets near other land of their area go, and others stay', () => {
  const ringArc = (code: string, ring: Ring): Arc => ({
    points: [...ring, ...ring.slice(0, 1)],
    left: code,
    right: SEA,
  });
  const islet = (code: string, x: number): Arc => ringArc(code, box(x, 0, x + 100, 100));
  const land = ringArc('a', box(0, 0, 5000, 5000));
  const alone = ringArc('a', box(9000, 0, 9200, 100));
  const other = islet('b', 5400);
  const arcs = [islet('a', 5200), islet('a', 9400), land, alone, other];
  expect(withoutIslets(arcs, { sea: SEA, thin: 200, near: 1000 })).toEqual([land, alone, other]);
});

test('a patch of another area goes with the islet that it is in', () => {
  const ringArc = (left: string, right: string, ring: Ring): Arc => ({
    points: [...ring, ...ring.slice(0, 1)],
    left,
    right,
  });
  const land = ringArc('a', SEA, box(0, 0, 5000, 5000));
  const inLand = ringArc('b', 'a', box(1000, 1000, 1050, 1050));
  const islet = ringArc('a', SEA, box(5200, 0, 5300, 100));
  const inIslet = ringArc('b', 'a', box(5220, 20, 5250, 50));
  const options = { sea: SEA, thin: 200, near: 1000 };
  expect(withoutIslets([land, inLand, islet, inIslet], options)).toEqual([land, inLand]);
});

test('a file made is the areas that went in', () => {
  const file = buildAreas(withSea, 'part', limits, true);
  const { territory, areas } = decodeAreas(file);
  const west = makeArea(areas.get('part')?.get('west') ?? []);
  expect(holds(west, { lon: 0.05, lat: 0.079 })).toBe(true);
  expect(holds(west, { lon: 0.05, lat: 0.081 })).toBe(false);
  expect(holds(makeArea(territory ?? []), { lon: 0.15, lat: 0.09 })).toBe(true);
  const samples = samplePlaces({ edges: withSea, sea: SEA }, limits, 200);
  expect(new Set(samples.map(({ code }) => code))).toEqual(new Set(['', 'west', 'east']));
  const made = new Map([...(areas.get('part') ?? [])].map(([code, p]) => [code, makeArea(p)]));
  expect(wrongPlaces(samples, made)).toEqual([]);
  made.delete('east');
  expect(wrongPlaces(samples, made).every(({ code }) => code === 'east')).toBe(true);
  expect(wrongPlaces(samples, made).length).toBeGreaterThan(0);
});

test('a file that is wrong, or lacks an area, stops the build (CTRY-72)', () => {
  const file = buildAreas(withSea, 'part', limits, true);
  expect(() => {
    checkAccuracy('part', withSea, file);
  }).not.toThrow();
  const { west = [], east = [] } = file.areas.part ?? {};
  expect(() => {
    checkAccuracy('part', withSea, { ...file, areas: { part: { west: east, east: west } } });
  }).toThrow('part: wrong at');
  expect(() => {
    checkAccuracy('part', withSea, { ...file, areas: { part: { west } } });
  }).toThrow('an area is missing');
});

test('a border is kept as its own tolerance says, and a coast as its own', () => {
  // Waves of 89 m: 101 corners on the border between two areas, 21 on the coast of one.
  const border = wave(101, 100, 80).map(([x, y]): Point => [10_000 + y, x]);
  const coast = wave(21, 400, 80).map(([x, y]): Point => [2000 + x, y]);
  const edges = edgesOf([
    ['west', [[[[0, 0], ...coast, [10_000, 0], ...border.slice(1), [0, 10_000]]]]],
    ['east', [[[...border, [20_000, 10_000], [20_000, 0]].toReversed() as Ring]]],
    [
      SEA,
      [[[[0, -5000], [20_000, -5000], [20_000, 0], [10_000, 0], ...coast.toReversed(), [0, 0]]]],
    ],
  ]);
  const corners = (border: number, coast: number): number =>
    buildAreas(edges, 'part', { border, coast, islet: 1000 }, true).arcs.reduce(
      (sum, arc) => sum + arc.length / 2,
      0,
    );
  expect(corners(50, 200)).toBeGreaterThan(100);
  expect(corners(200, 50)).toBeLessThan(60);
});

test('a download that is not the one recorded is refused (CTRY-77)', () => {
  expect(() => {
    checkSame('a/b.zip', undefined, 'x');
    checkSame('a/b.zip', 'x', 'x');
  }).not.toThrow();
  expect(() => {
    checkSame('a/b.zip', 'y', 'x');
  }).toThrow('b.zip is not the one recorded');
});

test('a queue gives the least first', () => {
  const queue = new Queue<string>();
  for (const [value, cost] of [
    ['c', 3],
    ['a', 1],
    ['b', 1],
    ['d', 9],
  ] as const) {
    queue.add(value, cost);
  }
  expect([1, 2, 3, 4, 5].map(() => queue.take()?.value)).toEqual(['a', 'b', 'c', 'd', undefined]);
});

test('names in capitals become words', () => {
  expect(
    ['OS I ØSTERDALEN', 'SØR-FRON', 'NESBYEN', 'MO I RANA', 'ÅNA-SIRA'].map(inLowerCase),
  ).toEqual(['Os i Østerdalen', 'Sør-Fron', 'Nesbyen', 'Mo i Rana', 'Åna-Sira']);
});
