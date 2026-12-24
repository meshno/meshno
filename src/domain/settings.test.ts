import { Ajv2020 } from 'ajv/dist/2020';
import { describe, expect, it, test } from 'vitest';
import defaults from '../../countries/defaults.json';
import schema from '../../countries/country.schema.json';
import { moana } from '../../test/invented';
import {
  advertHours,
  delaysFor,
  isValid,
  pathHashReach,
  resolveSettings,
  wrongChanges,
  type DelayRow,
  type Settings,
} from './settings';

const timing = defaults.settings.timing as DelayRow[];

describe('a setting', () => {
  const file = {
    settings: {
      ...moana.settings,
      floodMax: { value: 32, source: 'invented', why: { en: 'Small.' } },
    },
  };

  it('is the user’s, else the country’s, else the default (SET-01, SET-06)', () => {
    const { floodMax, multiAcks, frequency } = resolveSettings(file, defaults);
    expect(floodMax).toEqual({
      value: 32,
      from: 'country',
      source: 'invented',
      why: { en: 'Small.' },
    });
    expect(multiAcks).toEqual({ value: 0, from: 'default' });
    expect(frequency).toEqual({ value: 915.5, from: 'country', source: 'invented' });
    const changed = resolveSettings(file, defaults, { floodMax: 5, multiAcks: 1 });
    expect(changed.floodMax).toEqual({ value: 5, from: 'user' });
    expect(changed.multiAcks).toEqual({ value: 1, from: 'user' });
  });

  it('can be nothing by the user’s word, and the hours by key are the country’s', () => {
    const changed = { agcResetInterval: null, floodAdvertHours: 'key' } as const;
    const { agcResetInterval, floodAdvertHours } = resolveSettings(file, defaults, changed);
    expect(agcResetInterval).toEqual({ value: null, from: 'user' });
    expect(floodAdvertHours).toEqual({ value: [60, 85], from: 'user' });
  });
});

describe('what is valid (SET-03)', () => {
  it.each<[keyof Settings, unknown[], unknown[]]>([
    ['codingRate', [5, 8], [4, 9, 5.5, '5']],
    ['dutyCycle', [1, 100], [0, 101, 1.5, NaN]],
    ['txPower', [1, 22], [0, 23, Infinity]],
    ['agcResetInterval', [0, 4, 1020, null], [2, 1024, -4, undefined]],
    ['femRxGain', ['on', 'off', null], ['ON', true, '']],
    ['frequency', [869.618], [1e-7, 149, '868']],
    [
      'timing',
      [[[0, 2, 2, 20]]],
      [[], [[0, 1e-7, 1, 1]], [[0, 2.1, 1, 1]], [[0, 1, 1, 21]], [[0, 1, 1]]],
    ],
    ['pathHashMode', [0, 1, 2], [3, '1', null]],
    ['loopDetect', ['minimal', 'strict'], ['off', null]],
    ['floodMax', [1, 64], [0, 65]],
    ['floodMaxAdvert', [0, 64], [-1, 65]],
    ['advertInterval', [0, 60, 240], [58, 61, 242]],
    ['floodAdvertHours', [0, 3, 168, [60, 85]], [2, 169, [85, 60], [60, 97], [60]]],
    ['unscoped', ['limit', 'pass', 'drop'], ['none']],
    ['unscopedHops', [1, 64], [0, 65]],
    ['powerSaving', ['on'], ['yes']],
    ['sharePosition', ['pin', 'gps', 'no'], ['']],
    [
      'guestPassword',
      ['a', ' a ', 'ø'.repeat(7), ` ${'x'.repeat(15)} `, 'a\u00a0', null],
      ['', '  ', 'ø'.repeat(8), 'a\u0000', 'a\nb', 'a\u0085'],
    ],
    ['defaultRegion', ['none', 'motu'], ['', 'a\nb', null]],
  ])('%s', (name, right, wrong) => {
    for (const value of right) expect([value, isValid(name, value)]).toEqual([value, true]);
    for (const value of wrong) expect([value, isValid(name, value)]).toEqual([value, false]);
  });

  // The build has the schema, and the page the code: they have to say the same.
  it('is what the schema says, but for what chapter 04 adds', () => {
    const ajv = new Ajv2020({ strict: false });
    const values = [
      null,
      '',
      'on',
      'off',
      'strict',
      'gps',
      'drop',
      'abc',
      true,
      [],
      [[0, 1, 1, 3]],
      [60, 85],
      [3, 97],
      -1,
      0,
      0.5,
      1,
      2,
      3,
      4,
      5,
      7,
      8,
      12,
      13,
      22,
      23,
      58,
      60,
      61,
      64,
      65,
      96,
      100,
      101,
      240,
      242,
      500,
      501,
      1020,
      1021,
      1024,
      2500,
      2501,
    ];
    const mine: Partial<Record<keyof Settings, (value: unknown) => boolean>> = {
      // A user's hours are one number, which a country does not give.
      floodAdvertHours: (value) => Array.isArray(value),
      defaultRegion: (value) => value !== '',
      guestPassword: (value) => value !== null,
    };
    const settings = schema.properties.settings.properties as Record<
      string,
      { properties: { value: object } }
    >;
    for (const [name, { properties }] of Object.entries(settings)) {
      const bySchema = ajv.compile(properties.value);
      const key = name as keyof Settings;
      for (const value of values) {
        if (mine[key] && !mine[key](value)) continue;
        expect([name, value, isValid(key, value)]).toEqual([name, value, bySchema(value)]);
      }
    }
  });

  test('of what the user changes', () => {
    expect(wrongChanges({ floodMax: 5, floodAdvertHours: 'key', agcResetInterval: null })).toEqual(
      [],
    );
    expect(wrongChanges({ floodAdvertHours: 72 })).toEqual([]);
    expect(
      wrongChanges({
        floodMax: 0,
        floodAdvertHours: [60, 85],
        frequency: 868,
        bandwidth: 125,
        spreadingFactor: 9,
        timing: [[0, 1, 1, 1]],
        toString: 1,
        x: 1,
      }),
    ).toEqual([
      'floodMax',
      'floodAdvertHours',
      'frequency',
      'bandwidth',
      'spreadingFactor',
      'timing',
      'toString',
      'x',
    ]);
  });
});

describe('flood adverts by key (SET-40)', () => {
  it.each([
    ['0'.repeat(64), 66],
    ['F'.repeat(64), 68],
    ['0123456789ABCDEF'.repeat(4), 84],
    ['a'.repeat(64), 76],
  ])('%s gives %i', (key, hours) => {
    expect(advertHours([60, 85], key)).toBe(hours);
  });

  it('are 72 until the key is known (SET-41)', () => {
    expect(advertHours([60, 85], null)).toBe(72);
  });
});

describe('the delays (TIME-01, TIME-03)', () => {
  it.each([
    [0, [1.2, 0.6, 3]],
    [3, [1.2, 0.6, 3]],
    [4, [1.3, 0.7, 3]],
    [8, [1.7, 0.8, 4]],
    [11, [2.0, 0.9, 7]],
    [12, [2.0, 0.9, 8]],
    [50, [2.0, 0.9, 8]],
  ])('for %i neighbours', (neighbours, delays) => {
    expect(delaysFor(timing, neighbours).slice(1)).toEqual(delays);
  });

  it('are the first row where nothing is known', () => {
    expect(delaysFor(timing)).toEqual(timing[0]);
  });
});

test('the path hash modes reach 63, 32 and 21 hops', () => {
  expect([0, 1, 2].map(pathHashReach)).toEqual([
    { bytes: 1, hops: 63 },
    { bytes: 2, hops: 32 },
    { bytes: 3, hops: 21 },
  ]);
});
