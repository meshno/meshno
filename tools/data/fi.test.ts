import { expect, test } from 'vitest';
import { SEA } from './build.ts';
import { kommuneEdges } from './dk.ts';
import { postcodesOf } from './fi-sources.ts';
import { kuntaZones, layFinland, postcodeEdges } from './fi.ts';
import { LAND, WATER, type OsmArea } from './osm-areas.ts';
import { Locator } from './overlay.ts';
import type { Ring } from './planar.ts';

const box = (west: number, south: number, east: number, north: number): Ring => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
];
const area = (tags: Record<string, string>, ring: Ring): OsmArea => ({
  tags: new Map(Object.entries(tags)),
  shape: [[ring]],
});

const kallio = { admin_level: '8', ref: '091', name: 'Kallio', 'name:sv': 'Berghäll' };
const ekenas = { admin_level: '8', ref: '710', name: 'Ekenäs', 'name:fi': 'Tammisaari' };
const uusimaa = { admin_level: '4', 'ISO3166-2': 'FI-18', ref: 'FI181', name: 'Uusimaa' };
const land = box(1000, 1000, 9000, 9000);
const areas = [
  area(ekenas, box(5000, 0, 10_000, 10_000)),
  area(kallio, box(0, 0, 5000, 10_000)),
  area(uusimaa, box(0, 0, 10_000, 10_000)),
  // It is there twice, as Åland is, and a neighbour's has no number.
  area({ ...uusimaa, admin_level: '3' }, box(0, 0, 10_000, 10_000)),
  area({ admin_level: '8', name: 'Светогорск' }, box(10_000, 0, 20_000, 10_000)),
  area({ admin_level: '2', 'ISO3166-1': 'FI', name: 'Suomi' }, box(0, 0, 10_000, 10_000)),
];
const coast = land.map((b, i) => ({ a: land.at(i - 1) ?? b, b, left: LAND, right: WATER }));

test('kunnat have their land, their names and their maakunta, by its ISO number', () => {
  const { laid, kunta, maakunta } = layFinland(areas, coast, [2, 1], []);
  expect(maakunta).toEqual([{ code: '18', name: 'Uusimaa' }]);
  expect(kuntaZones(kunta, laid)).toEqual([
    { code: '091', name: 'Kallio', names: ['Berghäll'], in: { maakunta: ['18'] } },
    { code: '710', name: 'Ekenäs', names: ['Tammisaari'], in: { maakunta: ['18'] } },
  ]);
  const locator = new Locator(kommuneEdges(laid));
  expect([500, 3000, 7000, 9500, 11_000].map((x) => locator.at(x, 5000.5))).toEqual([
    SEA,
    '091',
    '710',
    SEA,
    '',
  ]);
});

test('one too few, or one twice, is refused', () => {
  expect(() => layFinland(areas, coast)).toThrow('2 areas, not 308');
  expect(() => layFinland([...areas, area(kallio, land)], coast, [3, 1], [])).toThrow('3 areas');
});

test('a border drawn a little apart, and ground inside another, are put right', () => {
  const pohjanmaa = area(
    { admin_level: '4', 'ISO3166-2': 'FI-12', name: 'Pohjanmaa' },
    box(0, 0, 5100, 10_000),
  );
  const rest = area(uusimaa, box(5100, 0, 10_000, 10_000));
  const patch = box(7000, 5000, 7500, 6000);
  const parts = [area(ekenas, box(5000, 0, 10_000, 10_000)), areas[5] ?? expect.fail()];
  const west = area(kallio, box(0, 0, 5000, 10_000));
  const both = [...parts, { ...west, shape: [...west.shape, [patch]] }, pohjanmaa, rest];
  const hole = { corner: patch[0] ?? expect.fail(), of: '091', inside: '710' };
  const { laid, kunta } = layFinland(both, coast, [2, 2], [hole]);
  expect(kuntaZones(kunta, laid)).toMatchObject([
    { code: '091', in: { maakunta: ['12'] } },
    { code: '710', in: { maakunta: ['18'] } },
  ]);
  const locator = new Locator(kommuneEdges(laid));
  expect([6000, 7200, 8000].map((x) => locator.at(x, 5500.5))).toEqual(['710', '091', '710']);
  expect(() => layFinland(both, coast, [2, 2], [{ ...hole, corner: [1, 1] }])).toThrow('no corner');
});

test('postcodes are read from the CSV, and a corner that makes one cross itself is moved', () => {
  // The first has a spike, 1 m wide at its end, that crosses itself.
  const csv = [
    'FID,posti_alue,nimi,geom',
    'a,00530,Kallio,"MULTIPOLYGON (((24 60, 24.02 60, 24.02 60.01, 24.03 60.01002, 24.02 60.01001, 24 60.02, 24 60)))"',
    'b,00100,"Etu-Töölö, keskusta","POLYGON ((23.98 60, 24 60, 24 60.02, 23.98 60))"',
    '',
  ].join('\n');
  const postcodes = postcodesOf(csv);
  expect(postcodes.map(({ code, name }) => [code, name])).toEqual([
    ['00100', 'Etu-Töölö, keskusta'],
    ['00530', 'Kallio'],
  ]);
  const edges = postcodeEdges(postcodes, [
    [
      [2_402_000, 6_001_001],
      [2_402_000, 6_001_000],
    ],
  ]);
  expect(Math.max(...edges.flatMap(({ a, b }) => [a[0], b[0]]))).toBe(2_402_000);
  const locator = new Locator(edges);
  const at = (lon: number): string => locator.at(lon * 1e5, 6_000_500.5);
  expect([23.99, 24.01, 24.05].map(at)).toEqual(['00100', '00530', '']);
});
