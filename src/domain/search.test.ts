import { describe, expect, it, test } from 'vitest';
import { readFileSync } from 'node:fs';
import defaults from '../../countries/defaults.json';
import { readFiles, siteOf } from '../../tools/site';
import { square } from '../../test/invented';
import type { ListedPlace, ZoneData } from './country';
import { holds, makeArea } from './geo';
import { locate } from './regions';
import { coordinateOf, makeIndex, placeIn, search, type Searchable } from './search';

const places: ListedPlace[] = [
  ['Nes', 2, 10, 60],
  ['Nesbyen', 1, 9, 60],
  ['Store Nes', 0, 8, 60],
  ['Sør-Fron', 3, 9.5, 61.5],
  ['Tromsø', 0, 18.95, 69.65, 'Romsa', 'Tromssa'],
  ['Ålborg', 0, 9.92, 57.05],
  ['Dup', 2, 5, 60],
  ['Dup', 3, 5.01, 60],
  ['Dup', 3, 8, 60],
];
const zones = [
  { level: 'post', code: '5014', name: 'Lægdene' },
  { level: 'post', code: '5015', name: 'Bergen', names: ['Bjørgvin'] },
  { level: 'post', code: '5016', name: 'Bergen' },
  { level: 'post', code: '5017', name: 'Bergen' },
  { level: 'post', code: '6001', name: 'Ålesund' },
  { level: 'post', code: '6002', name: 'Ålesund' },
];
const index = makeIndex([{ country: 'xa', places, zones }], [defaults.search.letters]);
const names = (text: string, limit = 10): string[] =>
  search(index, text, limit).found.map(({ name }) => name);

describe('searching', () => {
  it('compares without case, accents and letters of the tables (ZONE-82)', () => {
    for (const text of ['tromso', 'TROMSØ', 'Tromsö', ' tromso '])
      expect(names(text)).toEqual(['Tromsø']);
    for (const text of ['alborg', 'aalborg', 'Ålborg', 'Ålborg'])
      expect(names(text)).toEqual(['Ålborg']);
    expect(names('laegdene')).toEqual(['Lægdene']);
    expect(names('sor fron')).toEqual(['Sør-Fron']);
  });

  it('finds by other official names, and says by which (ZONE-83)', () => {
    expect(search(index, 'romsa', 5).found).toEqual([
      {
        country: 'xa',
        name: 'Tromsø',
        alias: 'Romsa',
        target: { kind: 'place', at: { lat: 69.65, lon: 18.95 } },
      },
    ]);
    expect(search(index, 'bjorgvin', 5).found).toMatchObject([
      { name: 'Bergen', alias: 'Bjørgvin' },
    ]);
    expect(search(index, 'tromso', 5).found).toMatchObject([{ alias: null }]);
  });

  it('matches at the start of a name or a word in it, names first, then by rank (ZONE-84, ZONE-85)', () => {
    expect(names('nes')).toEqual(['Nesbyen', 'Nes', 'Store Nes']);
    expect(names('es')).toEqual([]);
    expect(names('fron')).toEqual(['Sør-Fron']);
  });

  it('shows one of the same name at the same place once (ZONE-85)', () => {
    expect(names('dup')).toEqual(['Dup', 'Dup']);
  });

  it('gives a zone first for its whole code, also before text (ZONE-86)', () => {
    expect(names('5014')).toEqual(['Lægdene']);
    expect(names('5014 Bergen')).toEqual(['Lægdene']);
    expect(search(index, '5015', 5).found).toEqual([
      {
        country: 'xa',
        name: 'Bergen',
        alias: null,
        target: { kind: 'zone', level: 'post', code: '5015' },
      },
    ]);
    expect(names('501')).toEqual(['Lægdene', 'Bergen', 'Bergen', 'Bergen']);
  });

  it('gives a place once, with how many postcodes it has (ZONE-85)', () => {
    // The zones of a name are one row; a listed place of that name takes the count.
    expect(names('alesund')).toEqual(['Ålesund']);
    expect(search(index, 'alesund', 5).found).toMatchObject([
      { name: 'Ålesund', count: { n: 2 }, target: { kind: 'zone', code: '6001' } },
    ]);
    expect(search(index, 'bergen', 5).found).toMatchObject([
      { name: 'Bergen', count: { level: 'post', n: 3 } },
    ]);
    const withPlace = makeIndex(
      [{ country: 'xa', places: [['Bergen', 0, 5.3, 60.4]], zones }],
      [defaults.search.letters],
    );
    expect(search(withPlace, 'bergen', 5).found).toMatchObject([
      { name: 'Bergen', count: { n: 3 }, target: { kind: 'place' } },
    ]);
  });

  it('says whether there are more, and finds nothing for nothing', () => {
    expect(search(index, 'nes', 2)).toMatchObject({ more: true });
    expect(search(index, 'nes', 3)).toMatchObject({ more: false });
    for (const text of ['', '  ', '-', 'zzz']) expect(names(text)).toEqual([]);
  });

  it('is not led astray by what means something in a pattern', () => {
    for (const text of ['(', '[a', '.*', '\\', '$&']) expect(() => names(text)).not.toThrow();
    const odd = makeIndex(
      [{ country: 'xa', places: [['A+B', 0, 1, 1]], zones: [] }],
      [{ '+': ' plus ' }],
    );
    expect(search(odd, 'a plus b', 1).found).toHaveLength(1);
  });
});

describe('a coordinate (ZONE-87)', () => {
  it.each<[string, number, number]>([
    ['60.3975, 5.3245', 60.3975, 5.3245],
    ['60.3975 5.3245', 60.3975, 5.3245],
    ['60.3975;5.3245', 60.3975, 5.3245],
    ['60,3975 5,3245', 60.3975, 5.3245],
    ['60,3975; 5,3245', 60.3975, 5.3245],
    ['60,3975, 5,3245', 60.3975, 5.3245],
    [' 60 , 5 ', 60, 5],
    ['60.3975° 5.3245°', 60.3975, 5.3245],
    ['-33.9, -18.4', -33.9, -18.4],
    ['−33.9 18.4', -33.9, 18.4],
  ])('%s', (text, lat, lon) => {
    expect(coordinateOf(text)).toEqual({ lat, lon });
  });

  it.each([
    '',
    '60',
    '60,3975',
    '5014 12345',
    '60.3 5.3 1',
    '91, 5',
    '60, 181',
    'a, b',
    '6e1, 5',
    '1.2.3 4',
  ])('%j is none', (text) => {
    expect(coordinateOf(text)).toBeNull();
  });
});

describe('a place in an area', () => {
  test.each([
    ['a square', square(10, 60, 11, 61)],
    ['past 180', square(179.5, 0, 180.9, 1)],
    [
      'one with a hole in the middle',
      [[...(square(0, 0, 4, 4)[0] ?? []), ...(square(1, 1, 3, 3)[0] ?? [])]],
    ],
    ['several', [...square(0, 0, 1, 1), ...square(5, 5, 9, 9)]],
  ])('is in %s', (_, polygons) => {
    const area = makeArea(polygons);
    const place = placeIn(area);
    expect(place && holds(area, place)).toBe(true);
    expect(Math.abs(place?.lon ?? NaN)).toBeLessThanOrEqual(180);
  });

  it('is none where there is no ground', () => {
    expect(placeIn(makeArea([]))).toBeNull();
  });
});

describe('the real countries', () => {
  const site = siteOf(readFiles());
  const read = (path: string): unknown =>
    JSON.parse(readFileSync(new URL(`../../countries/${path}`, import.meta.url), 'utf8'));
  const searchable = site.countries.map(({ file }): Searchable => ({
    country: file.id,
    places: read(`${file.id}/places.json`) as ListedPlace[],
    zones: file.search.levels.flatMap((level) => {
      const { [level]: list = [] } = read(`${file.id}/zones.${level}.json`) as Record<
        string,
        ZoneData[]
      >;
      return list.map(({ code, name, names = [] }) => ({ level, code, name, names }));
    }),
  }));
  const letters = [
    site.defaults.search.letters ?? {},
    ...site.countries.map(({ file }) => file.search.letters ?? {}),
  ];
  const all = makeIndex(searchable, letters);
  const first = (text: string) => search(all, text, 8).found[0];

  it.each<[string, string, string, string | null]>([
    ['tromso', 'no', 'Tromsø', null],
    ['Tukholma', 'se', 'Stockholm', 'Tukholma'],
    ['kobenhavn', 'dk', 'København', null],
    ['helsingfors', 'fi', 'Helsinki', 'Helsingfors'],
    ['00530', 'fi', 'Kallio', null],
    ['Ålborg', 'dk', 'Aalborg', null],
    ['goteborg', 'se', 'Göteborg', null],
    ['5014', 'no', 'Bergen', null],
    ['5014 Bergen', 'no', 'Bergen', null],
    ['karasjohka', 'no', 'Karasjok', 'Kárášjohka'],
  ])('%s finds %s %s', (text, country, name, alias) => {
    expect(first(text)).toMatchObject({ country, name, alias });
  });

  it('has a place in every searchable zone, which is in its country (ZONE-81)', () => {
    let zones = 0;
    for (const country of site.countries) {
      for (const level of country.file.search.levels) {
        for (const { area, code } of country.zones.get(level) ?? []) {
          const place = area && placeIn(area);
          expect([code, place && holds(area, place)]).toEqual([code, true]);
          if (place && locate(place, site)?.country !== country) throw new Error(code);
          zones++;
        }
      }
    }
    // With LabLand’s two districts (CTRY-32).
    expect(zones).toBe(6395);
  });

  it('is quick enough while typing', () => {
    const start = performance.now();
    for (const text of ['s', 'st', 'sto', 'stock', 'stockholm']) search(all, text, 8);
    expect((performance.now() - start) / 5).toBeLessThan(100);
  });
});
