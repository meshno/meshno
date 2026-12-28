import { describe, expect, it } from 'vitest';
import { SimulatedTable } from '../../test/firmware';
import { readFiles, siteOf } from '../../tools/site';
import { blockFor, defaultRegionOf, NOT_READ, toPaste, type Choices, type Known } from './commands';
import type { Changed } from './settings';
import { locate, regionsAt, type Site } from './regions';
import { airports, moana, moanaData } from '../../test/invented';
import { makeCountry } from './country';
import { readTable } from './table';

const site = siteOf(readFiles());
const bryggen = { lat: 60.3975, lon: 5.3245 };
const none: Choices = {
  changed: {},
  limits: {},
  part: 'Bergenhus',
  ownerInfo: '',
  adminPassword: '',
  custom: [],
};
const linesOf = (
  choices: Partial<Choices> = {},
  known: Partial<Known> = {},
  place = bryggen,
): string[] => {
  const block = blockFor(place, site, { ...none, ...choices }, { ...NOT_READ, ...known });
  if ('refused' in block) throw new Error(`refused: ${block.refused.join()}`);
  return block.lines;
};
const changed = (change: Changed): string[] => linesOf({ changed: change });
const refusals = (choices: Partial<Choices>, place = bryggen): string[] => {
  const block = blockFor(place, site, { ...none, ...choices });
  return 'refused' in block ? block.refused : [];
};

describe('the block', () => {
  it('is the example of chapter 04, nothing changed and no repeater read (CMD-01, CMD-04)', () => {
    expect(linesOf()).toEqual([
      'set radio 869.618,62.5,8,8',
      'set dutycycle 10',
      'set agc.reset.interval 4',
      'set radio.fem.rxgain off',
      'set txdelay 1.2',
      'set direct.txdelay 0.6',
      'set rxdelay 3',
      'set repeat on',
      'set path.hash.mode 1',
      'set loop.detect minimal',
      'set multi.acks 0',
      'set flood.max 64',
      'set flood.max.advert 8',
      'set advert.interval 0',
      'set flood.advert.interval 72',
      'set name NO-5003 Bergenhus',
      'set lat 60.39750',
      'set lon 5.32450',
      'gps advert prefs',
      'region allowf *',
      'set flood.max.unscoped 6',
      'region def europe eu|europe no no-vest|no no-46 no-4601|no-46 no-4627|no no-bergen|no bgo',
      'region default no',
      'region save',
      'powersaving on',
      'reboot',
    ]);
  });

  it('keeps the order with everything in it (CMD-01)', () => {
    const lines = linesOf(
      {
        ownerInfo: ' Line one|two ',
        adminPassword: ' secret ',
        changed: { rxGain: 'on', guestPassword: 'hello' },
      },
      { power: 14, publicKey: 'a'.repeat(64) },
    );
    expect(lines.slice(1, 7)).toEqual([
      'set dutycycle 10',
      'set tx 14',
      'set agc.reset.interval 4',
      'set radio.fem.rxgain off',
      'set radio.rxgain on',
      'set txdelay 1.2',
    ]);
    expect(lines).toContain('set flood.advert.interval 76');
    const from = lines.indexOf('gps advert prefs');
    expect(lines.slice(from + 1, from + 5)).toEqual([
      'set guest.password hello',
      'set owner.info Line one|two',
      'password secret',
      'region allowf *',
    ]);
    expect(lines.slice(-2)).toEqual(['powersaving on', 'reboot']);
  });

  it('has a transmit power only where it is settled (CMD-07)', () => {
    expect(changed({ txPower: 20 }).filter((one) => one.startsWith('set tx '))).toEqual([]);
  });

  it('leaves out what is not sent (SET-13, SET-14)', () => {
    const lines = changed({ agcResetInterval: null, femRxGain: null });
    expect(lines.filter((one) => /agc|rxgain/.test(one))).toEqual([]);
  });

  it('has the hours that the user gave, or by key (SET-23)', () => {
    expect(changed({ floodAdvertHours: 12 })).toContain('set flood.advert.interval 12');
    expect(changed({ floodAdvertHours: 0 })).toContain('set flood.advert.interval 0');
    expect(changed({ floodAdvertHours: 'key' })).toContain('set flood.advert.interval 72');
  });

  it.each<[Changed, string[]]>([
    [{ unscoped: 'limit', unscopedHops: 10 }, ['region allowf *', 'set flood.max.unscoped 10']],
    [{ unscoped: 'pass' }, ['region allowf *', 'set flood.max.unscoped 64']],
    [{ unscoped: 'drop' }, ['region denyf *']],
  ])('messages without a region: %j (SET-24, SET-25)', (change, expected) => {
    const lines = changed(change).filter((one) => /region (allow|deny)f|unscoped/.test(one));
    expect(lines).toEqual(expected);
  });

  it.each<[Changed['sharePosition'], string | null, string[]]>([
    ['pin', null, ['set lat 60.39750', 'set lon 5.32450', 'gps advert prefs']],
    ['pin', '> share', ['set lat 60.39750', 'set lon 5.32450', 'gps advert prefs']],
    ['pin', '> none', ['set lat 60.39750', 'set lon 5.32450', 'gps advert prefs']],
    ['pin', '> prefs', ['set lat 60.39750', 'set lon 5.32450']],
    ['pin', 'Unknown command', ['set lat 60.39750', 'set lon 5.32450']],
    ['no', null, ['set lat 0.00000', 'set lon 0.00000', 'gps advert none']],
    ['no', '> none', ['set lat 0.00000', 'set lon 0.00000']],
    ['no', '> prefs', ['set lat 0.00000', 'set lon 0.00000', 'gps advert none']],
    ['no', '> share', ['set lat 0.00000', 'set lon 0.00000', 'gps advert none']],
    ['no', 'Unknown command', ['set lat 0.00000', 'set lon 0.00000']],
    ['gps', '> none', ['gps on', 'gps advert share']],
  ])('position %s after %s (SET-56 to SET-59)', (sharePosition = 'pin', gpsAdvert, expected) => {
    const lines = linesOf({ changed: { sharePosition } }, { gpsAdvert });
    expect(lines.filter((one) => /^set l(at|on) |^gps /.test(one))).toEqual(expected);
  });

  it.each<[Changed['sharePosition'], string | null, string[]]>([
    ['pin', null, ['set advert.loc prefs']],
    ['pin', '> prefs', []],
    ['pin', 'Unknown command', ['set advert.loc prefs']],
    ['no', null, ['set advert.loc none']],
    ['no', 'Unknown command', ['set advert.loc none']],
    ['no', '> none', []],
    ['gps', '> none', ['gps on', 'set advert.loc share']],
  ])('from 1.19, position %s after %s (SET-58)', (sharePosition = 'pin', gpsAdvert, expected) => {
    const lines = linesOf({ changed: { sharePosition } }, { gpsAdvert, hasAdvertLoc: true });
    expect(lines.filter((one) => /^gps |advert\.loc/.test(one))).toEqual(expected);
    // The stored position goes with the pin alone.
    expect(lines.some((one) => /^set l(at|on) /.test(one))).toBe(sharePosition === 'pin');
  });

  it('starts what is pasted by hand with power saving off, once (CMD-10)', () => {
    expect(toPaste(['a', 'powersaving on', 'reboot'])).toEqual([
      'powersaving off',
      'a',
      'powersaving on',
      'reboot',
    ]);
    expect(toPaste(['a', 'powersaving off', 'reboot'])).toEqual(['powersaving off', 'a', 'reboot']);
  });

  it('refuses one password for both, but not on a running repeater (SET-55, MESH-102)', () => {
    const choices = { changed: { guestPassword: 'both' }, adminPassword: 'both ' };
    expect(refusals(choices)).toEqual(['samePassword']);
    expect(linesOf(choices, { keepsPosition: true })).toContain('password both');
  });

  it('a running repeater is never given 0, 0 (MESH-87)', () => {
    const lines = linesOf(
      { changed: { sharePosition: 'no' } },
      { gpsAdvert: null, keepsPosition: true },
    );
    expect(lines.filter((one) => /^set l(at|on) |^gps /.test(one))).toEqual([]);
  });

  it('writes no negative zero, and five decimals (SET-57)', () => {
    const invented: Site = {
      countries: [makeCountry(moana, moanaData)],
      airports,
      defaults: site.defaults,
    };
    const block = blockFor({ lat: 0.2, lon: 180 - 1e-9 }, invented, { ...none, part: 'Vai' });
    expect('lines' in block && block.lines).toContain('set lon 180.00000');
    const equator = blockFor({ lat: -1e-9, lon: 179.75 }, invented, { ...none, part: 'Vai' });
    expect('lines' in equator && equator.lines).toContain('set lat 0.00000');
  });

  it('follows the limits that the user has changed (ZONE-50)', () => {
    const def = (limits: Choices['limits']): string | undefined =>
      linesOf({ limits }).find((one) => one.startsWith('region def'));
    expect(def({ levels: { no: { kommune: 0 } } })).not.toContain('no-4627');
    expect(def({ levels: { no: { kommune: 60 } } })).toContain('no-4624');
  });

  it('removes what is ticked, and only that (REG-14)', () => {
    const regions = regionsAt(bryggen, site) ?? [];
    const table = {
      allows: true,
      default: 'no',
      mayLack: false,
      regions: [
        ...regions.map(({ name, under }) => ({ name, under, allows: true, isValid: true })),
        { name: 'no-03', under: 'no', allows: true, isValid: true },
        { name: 'no-11', under: 'no', allows: true, isValid: true },
      ],
    };
    const lines = linesOf({}, { table, removed: new Set(['no-03']) });
    expect(lines.filter((one) => one.startsWith('region'))).toEqual([
      'region remove no-03',
      'region save',
    ]);
  });

  it('has power saving as it is set (SET-27)', () => {
    expect(changed({ powerSaving: 'off' }).at(-2)).toBe('powersaving off');
  });

  it('writes the delays of the country’s first row (TIME-04, TIME-05)', () => {
    const [no] = site.countries;
    if (!no) throw new Error('no country');
    const timing = {
      value: [
        [0, 1, 1, 2.5],
        [4, 2, 1, 3],
      ],
      source: 'invented',
    };
    const file = { ...no.file, settings: { ...no.file.settings, timing } };
    const other = { ...site, countries: [{ ...no, file }] };
    const block = blockFor(bryggen, other, none);
    expect('lines' in block && block.lines.filter((one) => /delay/.test(one))).toEqual([
      'set txdelay 1.0',
      'set direct.txdelay 1.0',
      'set rxdelay 2.5',
    ]);
  });

  it('drops the spaces at the ends of a password, and no other white space (SET-55)', () => {
    const lines = linesOf({ adminPassword: '  a b ', changed: { guestPassword: ' hello ' } });
    expect(lines).toContain('password a b');
    expect(lines).toContain('set guest.password hello');
    expect(linesOf({ adminPassword: 'a ' })).toContain('password a ');
  });

  it('is only what a repeater that has been read lacks (REG-26)', async () => {
    const simulated = new SimulatedTable();
    for (const one of linesOf().filter((one) => one.startsWith('region'))) simulated.command(one);
    const table = await readTable((one) => Promise.resolve(simulated.command(one)), []);
    if ('unanswered' in table) throw new Error('unanswered');
    const lines = linesOf({}, { table });
    expect(lines.filter((one) => one.startsWith('region'))).toEqual([]);
    expect(lines).toContain('set flood.max.unscoped 6');
  });
});

describe('there is no block', () => {
  it('without a place, or a place part (CMD-06)', () => {
    expect(refusals({}, { lat: 51.5, lon: -0.12 })).toEqual(['place']);
    expect(refusals({ part: '  ' })).toEqual(['name']);
  });

  it.each<[string, Partial<Choices>, string[]]>([
    ['a name too long', { part: 'x'.repeat(30) }, ['name']],
    ['a character', { part: 'a:b' }, ['name']],
    ['owner info of 120 bytes', { ownerInfo: 'x'.repeat(120) }, ['ownerInfo']],
    ['a control character', { ownerInfo: 'a\nreboot' }, ['ownerInfo']],
    ['a password of 16 bytes', { adminPassword: 'x'.repeat(16) }, ['adminPassword']],
    ['a control character in it', { adminPassword: 'a\rset' }, ['adminPassword']],
    ['a wrong setting', { changed: { floodMax: 0 } }, ['floodMax']],
    ['a wrong text', { changed: { guestPassword: 'a\nb' } }, ['guestPassword']],
    ['a region by hand that is two words', { custom: ['a b'] }, ['regions']],
    ['one that the place carries', { custom: ['no'] }, ['regions']],
    ['one twice', { custom: ['x', 'x'] }, ['regions']],
    ['a password of spaces', { adminPassword: '   ' }, ['adminPassword']],
    ['a password of 16 bytes in 8 letters', { adminPassword: 'ø'.repeat(8) }, ['adminPassword']],
    ['owner info of 120 bytes in 60 letters', { ownerInfo: 'ø'.repeat(60) }, ['ownerInfo']],
    ['a line break in the place', { part: 'a\rreboot' }, ['name']],
    ['a tab in the place', { part: 'a\tb' }, ['name']],
    ['a limit out of range', { limits: { border: 301 } }, ['limits']],
    ['a limit of another country', { limits: { levels: { se: { kommun: 5 } } } }, ['limits']],
    ['what only the country gives', { changed: { frequency: 433 } as Changed }, ['frequency']],
    ['a timing', { changed: { timing: [[0, 1, 1, 1]] } as Changed }, ['timing']],
    [
      'too many regions',
      { custom: Array.from({ length: 30 }, (_, i) => `own${String(i)}`) },
      ['regions'],
    ],
  ])('with %s', (_, choices, refused) => {
    expect(refusals(choices)).toEqual(refused);
  });

  it.each([0, 23, 14.5, NaN])('with a power of %d (SET-12)', (power) => {
    expect(blockFor(bryggen, site, none, { ...NOT_READ, power })).toEqual({ refused: ['txPower'] });
  });

  it.each([
    [60.3975, 365.3245],
    [60.3975, -354.6755],
    [91, 5],
    [NaN, 5],
  ])('at %f, %f, which is no coordinate (ZONE-01)', (lat, lon) => {
    expect(refusals({}, { lat, lon })).toEqual(['place']);
  });

  it('takes what is just within (SET-54, SET-55)', () => {
    expect(refusals({ ownerInfo: 'x'.repeat(119), adminPassword: 'x'.repeat(15) })).toEqual([]);
  });
});

describe('the default region (CTRY-65, SET-33)', () => {
  const at = (lat: number, lon: number, setting: string): string | null => {
    const location = locate({ lat, lon }, site);
    const regions = regionsAt({ lat, lon }, site);
    if (!location || !regions) throw new Error('refused');
    return defaultRegionOf(setting, regions, location);
  };

  it.each([
    ['none', null],
    ['country', 'no'],
    ['landsdel', 'no-vest'],
    ['fylke', 'no-46'],
    ['kommune', 'no-4601'],
    ['by', 'no-bergen'],
    ['flyplass', null],
    ['nowhere', null],
  ])('at Bryggen: %s', (setting, name) => {
    expect(at(bryggen.lat, bryggen.lon, setting)).toBe(name);
  });

  it('in Odense is the country’s only, and none where the place has none of the level', () => {
    expect(at(55.4, 10.39, 'country')).toBe('dk');
    expect(at(55.4, 10.39, 'omrade')).toBeNull();
    expect(at(60.628, 6.415, 'by')).toBeNull();
  });

  it('is never a neighbour’s', () => {
    const regions = regionsAt(bryggen, site, { levels: { no: { kommune: 60 } } }) ?? [];
    const location = locate(bryggen, site);
    if (!location) throw new Error('refused');
    const neighbours = regions.filter(
      ({ level, why }) => level === 'kommune' && why.kind === 'near',
    );
    expect(neighbours.length).toBeGreaterThan(1);
    expect(defaultRegionOf('kommune', regions, location)).toBe('no-4601');
    expect(defaultRegionOf('kommune', neighbours, location)).toBeNull();
  });
});
