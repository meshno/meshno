import { describe, expect, test } from 'vitest';
import type { Airport } from '../../src/domain/country';
import type { Position } from '../../src/domain/geo';
import { airportsOf, nearestSomewhere, rowsOf, withRetired } from './airports';
import { citiesOf, landsdelerOf, urbanAreasOf, type Table } from './points-cities';
import { featuresOf, readPlace, rowOf, shownOnce, type Place } from './points-places';

const name = (
  text: string,
  { language = 'norsk', status = 'hovednavn', spelling = 'godkjent', used = true } = {},
): string => `<app:Stedsnavn><app:offentligBruk>${String(used)}</app:offentligBruk>
  <app:navnestatus>${status}</app:navnestatus><app:språk>${language}</app:språk>
  <app:Skrivemåte><app:komplettskrivemåte>${text}</app:komplettskrivemåte>
  <app:skrivemåtestatus>${spelling}</app:skrivemåtestatus></app:Skrivemåte></app:Stedsnavn>`;

const feature = (
  names: string[],
  { kind = 'by', kommune = '5501', positions = ['69.654550 18.963659'] } = {},
): string => `<app:Sted>${positions.map((at) => `<gml:pos>${at}</gml:pos>`).join('')}
  ${names.join('')}<app:navneobjekttype>${kind}</app:navneobjekttype>
  <app:kommunenummer>${kommune}</app:kommunenummer></app:Sted>`;

const current = new Set(['5501', '5605']);
const place = (names: string[], rank: number, point: Position, kommuner = ['5501']): Place => ({
  names,
  rank,
  point,
  kommuner,
});

describe('the register', () => {
  test('features are read whole across chunks', async () => {
    async function* chunks() {
      yield await Promise.resolve('<a/></gml:featureM');
      yield 'ember><b/></gml:featureMember>';
      yield '</gml:FeatureCollection>';
    }
    const features: string[] = [];
    for await (const feature of featuresOf(chunks())) features.push(feature);
    expect(features).toEqual(['<a/>', '<b/>']);
  });

  test('the Norwegian name is shown, and the other official names are kept', () => {
    const names = [
      name('Romsa', { language: 'nordsamisk', spelling: 'vedtatt' }),
      name('Tromsø'),
      name('Tromssa', { language: 'kvensk', spelling: 'vedtatt' }),
    ];
    expect(readPlace(feature(names), current)).toEqual(
      place(['Tromsø', 'Romsa', 'Tromssa'], 0, [18.96366, 69.65455]),
    );
  });

  test('names that are not official are left out', () => {
    const names = [
      name('Tromsø'),
      name('Tromsøen', { spelling: 'historisk' }),
      name('Tromsey', { status: 'historisk' }),
      name('Foreslått', { spelling: 'foreslått' }),
      name('Uvurdert', { spelling: 'uvurdert' }),
      name('Ubrukt', { used: false }),
      name('Tromsø, indre'),
    ];
    expect(readPlace(feature(names), current)?.names).toEqual(['Tromsø']);
  });

  test('an adopted spelling comes before an approved one, and a main name before a side name', () => {
    const names = [
      name('Side', { status: 'sidenavn', spelling: 'vedtatt' }),
      name('Godkjent'),
      name('A &amp; B', { spelling: 'vedtatt' }),
    ];
    expect(readPlace(feature(names), current)?.names).toEqual(['A & B', 'Godkjent', 'Side']);
  });

  test.each([
    ['another kind', feature([name('Solheim')], { kind: 'grend' })],
    ['another country', feature([name('Longyearbyen')], { kommune: '2100' })],
    ['no official name', feature([name('Nerbygda', { spelling: 'foreslått' })])],
  ])('%s is left out', (_, text) => {
    expect(readPlace(text, current)).toBeNull();
  });

  test('of several points the first is taken, and the middle of an area', () => {
    const positions = ['69.1 18.1', '69.2 18.2'];
    expect(readPlace(feature([name('X')], { positions }), current)?.point).toEqual([18.1, 69.1]);
    const area = feature([name('X')], { positions: [] });
    const ring = '<gml:posList>69 18 69 20 70 20 70 18</gml:posList>';
    expect(readPlace(ring + area, current)?.point).toEqual([19, 69.5]);
    expect(() => readPlace(area, current)).toThrow('without a position');
  });

  test('one name at one place is shown once, by its best rank', () => {
    const ski = place(['Ski', 'Skii'], 4, [10.84, 59.72]);
    const town = place(['Ski'], 0, [10.835, 59.7195]);
    const far = place(['Ski'], 2, [11.5, 59.72]);
    expect(shownOnce([ski, far, town]).map(rowOf)).toEqual([
      ['Ski', 0, 10.835, 59.7195, 'Skii'],
      ['Ski', 2, 11.5, 59.72],
    ]);
  });
});

describe('cities and landsdeler', () => {
  const table: Table = {
    updated: '',
    dimension: {
      TettSted: {
        category: {
          index: { '1': 0, '2': 1, '3': 2, '4': 3, '5': 4, '9999': 5 },
          label: {
            '1': 'Østby/Åsby',
            '2': 'Liten',
            '3': 'Mindre',
            '4': 'Forstad',
            '5': 'Kirkenes',
            '9999': 'Ikke tettsted',
          },
        },
      },
      Tid: { category: { index: { '2026': 0 } } },
    },
    value: [40_000, 900, 800, 30_000, 10, 500_000],
  };
  const kommuner = new Map([
    ['4001', 'Østby'],
    ['4003', 'Åsby - Aas'],
    ['3401', 'Liten'],
    ['3201', 'Forstad'],
    ['5605', 'Sør-Varanger'],
  ]);
  const areas = urbanAreasOf(table, {
    name: '',
    lastModified: '',
    correspondenceMaps: [
      ['1', '4001'],
      ['1', '4003'],
      ['2', '3401'],
      ['3', '3401'],
      ['4', '3201'],
      ['5', '5605'],
    ].map(([sourceCode = '', targetCode = '']) => ({ sourceCode, targetCode })),
  });
  const towns = [
    place(['Åsby'], 0, [9.6, 59.2], ['4003']),
    place(['Østby'], 0, [9.5, 59.1], ['4001']),
    place(['Liten'], 0, [10, 61], ['3401']),
    place(['Kirkenes'], 0, [30, 69.7], ['5605']),
  ];

  test('large ones, each town of a joined area, the largest elsewhere, and Kirkenes', () => {
    // Finnmark has its largest by the rule, and Kirkenes besides.
    const alta = { name: 'Alta', residents: 20, kommuner: ['5605'] };
    const all = [...towns, place(['Alta'], 0, [23, 69.9], ['5605'])];
    expect(
      citiesOf([...areas, alta], all, kommuner).map(({ code, members }) => [code, members]),
    ).toEqual([
      ['no-alta', []],
      ['no-asby', ['4003']],
      ['no-kirkenes', []],
      ['no-liten', ['3401']],
      ['no-ostby', ['4001']],
    ]);
  });

  test('a town that the register does not have is refused', () => {
    expect(() => citiesOf(areas, towns.slice(1), kommuner)).toThrow('no town Åsby');
  });

  test('Sunnmøre is in Vestlandet and the rest of its fylke in Midt-Norge', () => {
    const regions = (kommune: string) => ({
      name: '',
      lastModified: '',
      correspondenceMaps: [{ sourceCode: '15003', targetCode: kommune }],
    });
    const codes = ['1508', '1506', '0301', '4601', '5001', '4204', '5601'];
    expect(landsdelerOf(codes, regions('1508')).map((one) => [one.code, ...one.kommuner])).toEqual([
      ['vest', '1508', '4601'],
      ['ost', '0301'],
      ['sor', '4204'],
      ['midt', '1506', '5001'],
      ['nord', '5601'],
    ]);
    expect(() => landsdelerOf(codes, regions('1599'))).toThrow('1599');
    expect(() => landsdelerOf([...codes, '9901'], regions('1508'))).toThrow('9901');
  });
});

describe('airports', () => {
  const airport = (code: string, point: Position): Airport => ({ code, name: code, point });

  test('quotes, commas and line breaks in a value', () => {
    expect(rowsOf('a,b,c\r\n"x, ""y""\nz",,\n')).toEqual([
      ['a', 'b', 'c'],
      ['x, "y"\nz', '', ''],
    ]);
  });

  test('those with scheduled service and a code, but no heliports', () => {
    const csv = `type,name,latitude_deg,longitude_deg,scheduled_service,iata_code
large_airport,"Bergen, Flesland",60.2934001,5.2181,yes,BGO
heliport,Værøy,67.6,12.7,yes,VRY
small_airport,Voss,60.6,6.5,no,VOS
small_airport,Uten,60.6,6.5,yes,
`;
    expect(airportsOf(csv)).toEqual([
      { code: 'bgo', name: 'Bergen, Flesland', point: [5.2181, 60.2934] },
    ]);
    expect(() => airportsOf('type,name\n')).toThrow('latitude_deg');
  });

  test('only those that are the nearest to some place in a box or near it', () => {
    const airports = [
      airport('mid', [10.5, 60.5]),
      airport('sid', [11.9, 60.5]),
      // Nearest to the box's south edge, though it is outside.
      airport('out', [10.5, 59.9]),
      // Behind sid from everywhere in the box.
      airport('far', [14, 60.5]),
    ];
    const found = nearestSomewhere(airports, [[10, 60, 11, 61]]);
    expect(found.map(({ code }) => code)).toEqual(['mid', 'out', 'sid']);
  });

  test('one that is no longer listed is kept as retired, and one that is listed again is open', () => {
    const [one, two] = [airport('one', [1, 1]), airport('two', [2, 2])];
    expect(withRetired([one], [{ ...one, retired: true }, two], [one])).toEqual([
      one,
      { ...two, retired: true },
    ]);
  });

  test('one that is open, but not the nearest anywhere, stays open', () => {
    const [one, two] = [airport('one', [1, 1]), airport('two', [2, 2])];
    expect(withRetired([one], [one, two], [one, two])).toEqual([one, two]);
  });
});
