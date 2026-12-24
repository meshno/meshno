import { describe, expect, test } from 'vitest';
import type { Position } from '../../src/domain/geo.ts';
import type { Arc } from './arcs.ts';
import { SEA } from './build.ts';
import { withoutIslets } from './islets.ts';
import { disagreeing, landAndWater, LAND, WATER, type OsmArea } from './osm-areas.ts';
import { overlay } from './overlay.ts';
import { type Edge, type Point, type Ring } from './planar.ts';
import type { Place } from './points-places.ts';
import { citiesOf } from './se-cities.ts';
import { kommunerOf, lanOf, urbanAreasOf, type Table } from './se-sources.ts';
import { checkFilled, cutAtCoast, kommunEdges } from './se.ts';

const box = (west: number, south: number, east: number, north: number): Ring => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
];
/** Land to the left of the way from point to point. */
const coastOf = (...points: Point[]): Edge[] =>
  points.slice(1).map((b, i) => ({ a: points[i] ?? b, b, left: LAND, right: WATER }));
const island = (ring: Ring): Edge[] => coastOf(...ring, ...ring.slice(0, 1));
const faceAt = (edges: Edge[], [x, y]: Point): string[] =>
  edges.filter(({ a, b }) => a[1] > y !== b[1] > y && a[0] === x).map((e) => e.left + e.right);

const area = (code: string, ...rings: Ring[]): OsmArea => ({
  tags: new Map([
    ['admin_level', '7'],
    ['ref:scb', code],
    ['short_name', `K${code}`],
  ]),
  shape: rings.map((ring) => [ring]),
});
const sweden = (...rings: Ring[]): OsmArea => ({
  tags: new Map([
    ['admin_level', '2'],
    ['ISO3166-1', 'SE'],
  ]),
  shape: rings.map((ring) => [ring]),
});
const named = (...codes: string[]) => codes.map((code) => ({ code, name: `K${code}` }));

// Two kommuner side by side, with land in the south, and an island one in the east, all at sea.
const west = area('01', box(0, 0, 10_000, 10_000));
const east = area('02', box(10_000, 0, 20_000, 10_000));
const alone = area('03', box(40_000, 0, 50_000, 10_000));
const all = [west, east, alone];
const borders = kommunEdges(all, named('01', '02', '03'));
/** Ends outside, as it does where the extract ends. */
const mainland = coastOf(
  [20_100, 5000],
  ...[17, 16, 15, 14, 13].map((x): Point => [x * 1000, 5000]),
  [12_000, 5001],
  [-50, 5000],
);
const isle = island(box(44_000, 4000, 46_000, 6000));

describe('kommuner', () => {
  test('each has its shape by its code', () => {
    expect(new Set(borders.flatMap(({ left, right }) => [left, right]))).toEqual(
      new Set(['01', '02', '03', '']),
    );
  });

  test.each<[string, OsmArea[], string]>([
    ['one too few', [west], '1 kommuner'],
    ['one too many', [west, east, alone], '3 kommuner'],
    ['another code', [west, alone], '02 is K02, and is undefined'],
    ['one twice', [west, west], '02 is K02, and is undefined'],
  ])('%s is refused', (_, areas, words) => {
    expect(() => kommunEdges(areas, named('01', '02'))).toThrow(words);
  });

  test('another name is refused', () => {
    expect(() => kommunEdges([west], [{ code: '01', name: 'Åre' }])).toThrow(
      '01 is Åre, and is K01',
    );
  });
});

describe('the territory', () => {
  const land = box(0, 0, 20_000, 10_000);
  const isles = box(40_000, 0, 50_000, 10_000);

  test('is filled by the kommuner', () => {
    expect(() => {
      checkFilled(borders, [...all, sweden(land, isles)]);
    }).not.toThrow();
  });

  test.each<[string, OsmArea[], OsmArea[]]>([
    ['a gap', [west, area('02', box(10_001, 0, 20_000, 10_000)), alone], [sweden(land, isles)]],
    ['an overlap', [west, area('02', box(9000, 2, 20_000, 10_000)), alone], [sweden(land, isles)]],
    ['a kommun outside it', all, [sweden(land)]],
    ['ground without a kommun', [west, alone], [sweden(land, isles)]],
  ])('%s is refused', (_, kommuner, territory) => {
    const codes = kommuner.map(({ tags }) => tags.get('ref:scb') ?? '');
    expect(() => {
      checkFilled(kommunEdges(kommuner, named(...codes)), [...kommuner, ...territory]);
    }).toThrow(/do not fill|overlap/);
  });

  test('there has to be one', () => {
    expect(() => {
      checkFilled(borders, all);
    }).toThrow('not one Sweden');
  });
});

describe('the coast', () => {
  test('is where a kommun ends, also where it runs out of the extract', () => {
    const edges = cutAtCoast(borders, [...mainland, ...isle], []);
    expect(faceAt(edges, [10_000, 2500])).toEqual(['0102']);
    expect(faceAt(edges, [10_000, 7500])).toEqual([]);
    expect(faceAt(edges, [20_000, 2500])).toEqual(['02']);
    expect(faceAt(edges, [20_000, 7500])).toEqual([SEA]);
    expect(faceAt(edges, [40_000, 2500])).toEqual([SEA]);
    expect(faceAt(edges, [44_000, 5000])).toEqual([SEA + '03']);
    expect(disagreeing(edges)).toEqual([]);
  });

  test('of land on land is none, where that is known', () => {
    const onLand = island(box(5000, 1000, 5100, 1100));
    const coast = [...mainland, ...isle, ...onLand];
    expect(() => cutAtCoast(borders, coast, [])).toThrow('the coast is wrong at 5000,1000');
    const edges = cutAtCoast(borders, coast, [[5050, 1050]]);
    expect(faceAt(edges, [5000, 1050])).toEqual([]);
  });

  test('is refused where it is broken', () => {
    const broken = coastOf([20_100, 5000], [13_000, 5000]);
    expect(() => cutAtCoast(borders, [...broken, ...isle], [])).toThrow('broken');
    const turned = coastOf([-50, 5000], [12_000, 5001]).concat(
      coastOf([20_100, 5000], [12_000, 5001]),
    );
    expect(() => cutAtCoast(borders, [...turned, ...isle], [])).toThrow('broken');
  });

  test('is refused where there is none to say what is land', () => {
    expect(() => cutAtCoast(borders, mainland, [])).toThrow('no coast can be reached');
  });

  test('says which side is land to all that is laid', () => {
    const laid = landAndWater(
      overlay([borders, [...mainland, ...isle]], []),
      1,
      ([code]) => code !== '',
    );
    const at = (x: number, y: number): string[] =>
      laid
        .filter(({ a, b }) => a[0] === x && a[1] < y && b[1] > y)
        .map(({ left }) => left[1] ?? '');
    expect(at(0, 2500)).toEqual([LAND]);
    expect(at(0, 7500)).toEqual([WATER]);
    expect(at(50_000, 5000)).toEqual([WATER]);
  });
});

test('what is left of an islet that touches itself goes with it', () => {
  const arc = (left: string, right: string, ...points: Point[]): Arc => ({ left, right, points });
  const land = arc('a', SEA, ...box(0, 0, 5000, 5000), [0, 0]);
  const outer = arc('a', SEA, [5200, 0], [5300, 0], [5300, 50], [5200, 0]);
  const above = arc('a', SEA, [5200, 0], [5210, 5], [5220, 4]);
  const below = arc(SEA, 'a', [5200, 0], [5210, 3], [5220, 4]);
  const border = arc('a', 'b', [5200, 0], [5210, 5], [5220, 4]);
  const options = { sea: SEA, thin: 200, near: 1000 };
  expect(withoutIslets([land, outer, above, below], options)).toEqual([land]);
  expect(withoutIslets([land, above, below], options)).toEqual([land, above, below]);
  expect(withoutIslets([land, outer, border, below], options)).toEqual([land, border, below]);
});

const tableOf = (rows: [string, string, number | null][]): Table => ({
  updated: '2026-03-25T07:00:00Z',
  dimension: {
    Region: {
      category: {
        index: Object.fromEntries(rows.map(([code], i) => [code, i])),
        label: Object.fromEntries(rows.map(([code, label]) => [code, label])),
      },
    },
  },
  value: rows.map(([, , value]) => value),
});

describe('SCB', () => {
  const regions = tableOf([
    ['00', 'Riket', 1],
    ['12', 'Skåne län', 1],
    ['1280', 'Malmö', 1],
    ['01', 'Stockholms län', 1],
    ['0180', 'Stockholm', 1],
  ]);

  test('a län has its short name, and its full one', () => {
    expect(lanOf(regions)).toEqual([
      { code: '01', name: 'Stockholm', full: 'Stockholms län' },
      { code: '12', name: 'Skåne', full: 'Skåne län' },
    ]);
    expect(() => lanOf(tableOf([['02', 'Skåne', 1]]))).toThrow('not the name of a län: Skåne');
  });

  test('kommuner are those with four digits', () => {
    expect(kommunerOf(regions)).toEqual([
      { code: '0180', name: 'Stockholm' },
      { code: '1280', name: 'Malmö' },
    ]);
  });

  test('urban areas that are no more are left out', () => {
    const table = tableOf([
      ['T00', 'Summa riket', 9],
      ['0127TB106', 'Alby ', 300],
      ['0160TB101', 'Arninge', null],
    ]);
    expect(urbanAreasOf(table)).toEqual([{ kommun: '0127', name: 'Alby', residents: 300 }]);
  });
});

describe('cities', () => {
  const lan = [
    { code: '09', name: 'Gotland' },
    { code: '22', name: 'Västernorrland' },
  ];
  const kommuner = [
    { code: '0980', name: 'Gotland' },
    { code: '2280', name: 'Härnösand' },
    { code: '2281', name: 'Sundsvall' },
  ];
  const areas = [
    { kommun: '0980', name: 'Visby', residents: 26_000 },
    { kommun: '2280', name: 'Härnösand', residents: 18_000 },
    { kommun: '2281', name: 'Sundsvall och Timrå', residents: 70_000 },
    { kommun: '0163', name: 'Upplands Väsby och Sollentuna', residents: 150_000 },
    { kommun: '2281', name: 'Matfors och Vattjom', residents: 49_999 },
  ];
  const town = (name: string, kommun: string, rank = 1, point: Position = [18, 62]): Place => ({
    names: [name],
    rank,
    point,
    kommuner: [kommun],
  });
  const places = [
    town('Visby', '0980', 1, [18.29, 57.63]),
    town('Härnösand', '2280'),
    town('Sundsvall', '2281', 0),
    town('Sundsvall', '2281', 3),
    town('Sundsvall', '0980', 0),
  ];

  test('are the large urban areas and the seats of the län', () => {
    expect(citiesOf(areas, places, lan, kommuner)).toEqual([
      { code: 'se-harnosand', name: 'Härnösand', point: [18, 62], members: ['2280'] },
      { code: 'se-sundsvall', name: 'Sundsvall', point: [18, 62], members: ['2281'] },
      { code: 'se-visby', name: 'Visby', point: [18.29, 57.63], members: [] },
    ]);
  });

  test.each<[string, typeof areas, Place[], string]>([
    ['a seat that is missing', areas.slice(1), places, '0 seats of län 09'],
    ['a seat that is there twice', [...areas, ...areas.slice(0, 1)], places, '2 seats of län 09'],
    ['a town that is missing', areas, places.slice(1), '0 places for Visby in 0980'],
    ['a town that is there twice', areas, [...places, ...places], '2 places for'],
    [
      'a new joined area',
      [...areas, { kommun: '2280', name: 'Åby och Ö', residents: 60_000 }],
      places,
      'which city is Åby och Ö?',
    ],
  ])('%s is refused', (_, urban, towns, words) => {
    expect(() => citiesOf(urban, towns, lan, kommuner)).toThrow(words);
  });
});
