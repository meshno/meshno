import { describe, expect, it } from 'vitest';
import defaults from '../countries/defaults.json';
import { okria, square } from '../test/invented';
import { makeCountry, type Channel, type Country, type ZoneData } from '../src/domain/country';
import type { Site } from '../src/domain/regions';
import { makeChannelNames, spell } from './channels';
import { readFiles, siteOf } from './site';

interface Invented {
  id: string;
  /** Broad to narrow; `by` is a level of points. */
  levels: string[];
  zones: Record<string, ZoneData[]>;
  channels?: Channel[];
}

const area = (code: string, name: string, groups: Record<string, string[]> = {}): ZoneData => ({
  code,
  name,
  area: square(0, 0, 1, 1),
  in: groups,
});
const point = (code: string, name: string): ZoneData => ({ code, name, point: [0.5, 0.5] });

function countryOf({ id, levels, zones, channels }: Invented): Country {
  const file = {
    ...okria,
    id,
    tag: id,
    languages: ['en'],
    levels: levels.map((level) => ({ id: level, label: { en: level }, tag: `${id}-{code}` })),
    channels: channels ?? levels.map((level) => ({ every: level })),
  };
  return makeCountry(file, { territory: square(0, 0, 1, 1), zones });
}

const siteOfAll = (...countries: Invented[]): Site => ({
  countries: countries.map(countryOf),
  airports: [],
  defaults,
});
const namesOf = (
  recorded: Record<string, string>,
  ...countries: Invented[]
): Record<string, string> => makeChannelNames(siteOfAll(...countries), recorded).names;

describe('the spelling (CHAN-30)', () => {
  it.each([
    ['Møre og Romsdal', 'more-og-romsdal'],
    ['Ålesund', 'alesund'],
    ['Burlöv', 'burlov'],
    ['  Ærø!!  Ø ', 'aero-o'],
    ['Malmö–Lund 2', 'malmo-lund-2'],
    ['Малград', ''],
  ])('%s is %s', (text, name) => {
    expect(spell(text, defaults.channels.letters)).toBe(name);
  });
});

describe('the names made', () => {
  it('give a name that a country lists to its channel, and its region no other (CHAN-22)', () => {
    const xa = {
      id: 'xa',
      levels: ['motu'],
      zones: { motu: [area('1', 'Moana'), area('2', 'Tasi')] },
      channels: [
        { name: 'moana', region: 'xa' },
        { every: 'motu' },
        { name: 'tasi', region: 'xa-2' },
      ],
    };
    expect(namesOf({}, xa)).toEqual({ 'xa-1': 'moana-motu' });
  });

  it('give an area in a point of its name none (CHAN-23)', () => {
    const xa = {
      id: 'xa',
      levels: ['motu', 'by'],
      zones: { motu: [area('1', 'Ōkai', { by: ['ok'] })], by: [point('ok', 'Okai')] },
    };
    const made = makeChannelNames(siteOfAll(xa), {});
    expect(made).toEqual({ names: { 'xa-ok': 'okai' }, served: { 'xa-1': 'xa-ok' } });
  });

  it('give a zone named as its group, and alone in it, none (CHAN-24)', () => {
    const levels = ['vanua', 'motu', 'by'];
    const alone: Invented = {
      id: 'xa',
      levels,
      zones: { vanua: [area('v', 'Tasi')], motu: [area('1', 'Tasi', { vanua: ['v'] })] },
    };
    expect(makeChannelNames(siteOfAll(alone), {}).served).toEqual({ 'xa-1': 'xa-v' });
    const two = structuredClone(alone);
    two.zones = {
      ...two.zones,
      motu: [area('1', 'Tasi', { vanua: ['v'] }), area('2', 'Rua', { vanua: ['v'] })],
    };
    expect(makeChannelNames(siteOfAll(two), {}).served).toEqual({});
    const withPoint = structuredClone(alone);
    withPoint.zones = {
      ...withPoint.zones,
      motu: [area('1', 'Tasi', { vanua: ['v'], by: ['t'] })],
      by: [point('t', 'Tasi')],
    };
    expect(makeChannelNames(siteOfAll(withPoint), {})).toEqual({
      names: { 'xa-t': 'tasi' },
      served: { 'xa-1': 'xa-t', 'xa-v': 'xa-t' },
    });
  });

  it('go through the five, broad before narrow and points preferred (CHAN-25, CHAN-26)', () => {
    const xa = {
      id: 'xa',
      levels: ['vanua', 'motu', 'by'],
      zones: {
        vanua: [area('a', 'Uta'), area('b', 'Tai')],
        motu: [
          area('1', 'Uta', { vanua: ['b'] }),
          area('2', 'Rua', { vanua: ['a'] }),
          area('3', 'Rua', { vanua: ['b'] }),
          area('4', 'Lua', { vanua: ['a'] }),
        ],
        by: [point('lua', 'Lua')],
      },
      channels: [
        { every: 'vanua' },
        { every: 'motu' },
        { every: 'by', prefer: true } as const,
        { name: 'rua-motu', region: 'xa' },
      ],
    };
    expect(namesOf({}, xa)).toEqual({
      'xa-a': 'uta',
      'xa-b': 'tai',
      'xa-1': 'uta-motu',
      'xa-2': 'rua-uta',
      'xa-3': 'rua-tai',
      'xa-4': 'lua-motu',
      'xa-lua': 'lua',
    });
  });

  it('give a name wanted by equals to nobody, then go on (CHAN-26)', () => {
    const level = (id: string, name: string): Invented => ({
      id,
      levels: ['motu'],
      zones: { motu: [area('1', name)] },
      channels: [{ every: 'motu' }],
    });
    expect(namesOf({}, level('xa', 'Tasi'), level('xb', 'Tasi'))).toEqual({
      'xa-1': 'tasi-xa',
      'xb-1': 'tasi-xb',
    });
  });

  it('skip a name over 31 bytes with its # (CHAN-27)', () => {
    const xa = {
      id: 'xa',
      levels: ['motu'],
      zones: { motu: [area('1', 'a'.repeat(30)), area('2', 'b'.repeat(31))] },
    };
    expect(namesOf({}, xa)).toEqual({ 'xa-1': 'a'.repeat(30), 'xa-2': 'xa-2' });
  });

  it('keep a recorded name, and pass it on with the channel (CHAN-28)', () => {
    const xa = { id: 'xa', levels: ['motu'], zones: { motu: [area('1', 'Tasi')] } };
    expect(namesOf({ 'xa-1': 'old', 'xa-9': 'gone' }, xa)).toEqual({ 'xa-1': 'old' });
    const withPoint = {
      id: 'xa',
      levels: ['motu', 'by'],
      zones: { motu: [area('1', 'Tasi', { by: ['t'] })], by: [point('t', 'Tasi')] },
    };
    expect(namesOf({ 'xa-1': 'old' }, withPoint)).toEqual({ 'xa-t': 'old' });
  });

  it('do not depend on the order of the files or zones (CHAN-29)', () => {
    let state = 7;
    const random = (): number => (state = (state * 48271) % 2147483647) / 2147483647;
    const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)] as T;
    const shuffled = <T>(list: T[]): T[] =>
      list
        .map((item) => ({ item, key: random() }))
        .sort((a, b) => a.key - b.key)
        .map(({ item }) => item);
    const words = ['Tasi', 'Rua', 'Tolu', 'Ōkai', 'Okai'];
    const some = (codes: string[]): string[] => codes.filter(() => random() < 0.6);
    for (let set = 0; set < 2000; set++) {
      const countries = ['xa', 'xb'].map((id): Invented => {
        const lag = [area('l', pick(words))];
        const vanua = ['a', 'b'].map((code) => ({
          ...area(code, pick(words), { lag: ['l'] }),
          ...(random() < 0.3 && { full: `${pick(words)} Vanua` }),
        }));
        const motu = [1, 2, 3, 4].map((n) =>
          area(String(n), pick(words), { vanua: some(['a', 'b']), by: some(['p', 'q']) }),
        );
        const by = [point('p', pick(words)), point('q', pick(words))];
        const channels: Channel[] = [
          { every: 'lag' },
          { every: 'vanua' },
          { every: 'motu' },
          { every: 'by', prefer: true },
          ...(random() < 0.3
            ? [{ name: `${id}-listed`, region: `${id}-${pick(['a', 'p'])}` }]
            : []),
        ];
        const levels = ['lag', 'vanua', 'motu', 'by'];
        return { id, levels, zones: { lag, vanua, motu, by }, channels };
      });
      const reordered = shuffled(countries).map((country) => ({
        ...country,
        zones: Object.fromEntries(
          shuffled(Object.entries(country.zones)).map(([level, zones]) => [
            level,
            shuffled(zones).map((zone) => ({
              ...zone,
              in: Object.fromEntries(
                shuffled(Object.entries(zone.in ?? {})).map(([of, codes]) => [of, shuffled(codes)]),
              ),
            })),
          ]),
        ),
        channels: shuffled(country.channels ?? []),
      }));
      const made = (list: Invented[]): object => makeChannelNames(siteOfAll(...list), {});
      expect(made(reordered)).toEqual(made(countries));
    }
  });

  it('follow a chain of one name to its end, and give a tie to nobody (CHAN-24, CHAN-23)', () => {
    const chain = {
      id: 'xa',
      levels: ['v', 'm', 'n'],
      zones: {
        v: [area('v', 'Tasi')],
        m: [area('m', 'Tasi', { v: ['v'] })],
        n: [area('n', 'Tasi', { m: ['m'], v: ['v'] })],
      },
    };
    expect(makeChannelNames(siteOfAll(chain), {})).toEqual({
      names: { 'xa-v': 'tasi' },
      served: { 'xa-m': 'xa-v', 'xa-n': 'xa-v' },
    });
    const twoPoints = {
      id: 'xa',
      levels: ['motu', 'by'],
      zones: {
        motu: [area('1', 'Tasi', { by: ['p', 'q'] })],
        by: [point('p', 'Tasi'), point('q', 'Tasi')],
      },
    };
    expect(makeChannelNames(siteOfAll(twoPoints), {}).served).toEqual({});
  });

  it('name a zone after the nearest group, listed or not, and not between two (CHAN-25)', () => {
    const xa = {
      id: 'xa',
      levels: ['vanua', 'motu'],
      zones: {
        vanua: [area('a', 'Uta'), area('b', 'Tai')],
        motu: [
          area('1', 'Rua', { vanua: ['a'] }),
          area('2', 'Rua', { vanua: ['b'] }),
          area('3', 'Lua', { vanua: ['a', 'b'] }),
          area('4', 'Lua', { vanua: ['b'] }),
        ],
      },
      channels: [
        { every: 'vanua' },
        { every: 'motu' },
        { name: 'listed', region: 'xa-a' },
        { name: 'rua-motu', region: 'xa' },
        { name: 'lua-motu', region: 'xa' },
      ],
    };
    expect(namesOf({}, xa)).toMatchObject({
      'xa-1': 'rua-uta',
      'xa-2': 'rua-tai',
      'xa-3': 'lua-xa',
      'xa-4': 'lua-tai',
    });
  });

  it('keep a region’s own recorded name before one passed on, and never a listed one (CHAN-28, CHAN-22)', () => {
    const withPoint = {
      id: 'xa',
      levels: ['motu', 'by'],
      zones: { motu: [area('1', 'Tasi', { by: ['t'] })], by: [point('t', 'Tasi')] },
      channels: [{ every: 'motu' }, { every: 'by' }, { name: 'taken', region: 'xa' }],
    };
    expect(namesOf({ 'xa-1': 'passed', 'xa-t': 'own' }, withPoint)).toEqual({ 'xa-t': 'own' });
    expect(namesOf({ 'xa-1': 'own', 'xa-t': 'own' }, withPoint)).toEqual({ 'xa-t': 'own' });
    expect(namesOf({ 'xa-t': 'taken' }, withPoint)).toEqual({ 'xa-t': 'tasi' });
  });
});

describe('the real names', () => {
  const site = siteOf(readFiles());
  const { names, served } = makeChannelNames(site, {});

  it('are as chapter 09 says', () => {
    expect(Object.keys(names)).toHaveLength(1015);
    expect(Object.keys(served)).toHaveLength(51);
    expect(names).toMatchObject({
      'no-oslo': 'oslo',
      'se-stockholm': 'stockholm',
      se01: 'stockholms-lan',
      se09: 'gotland',
      'se-lund': 'lund',
      'no-1112': 'lund-kommune',
      'no-1818': 'heroy-nordland',
      'no-1515': 'heroy-more-og-romsdal',
    });
    expect(served).toMatchObject({ 'no-0301': 'no-oslo', 'no-03': 'no-oslo', se0980: 'se09' });
  });
});
