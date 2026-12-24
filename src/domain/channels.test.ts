import { describe, expect, it } from 'vitest';
import names from '../../countries/channels.json';
import defaults from '../../countries/defaults.json';
import { airports, moana, moanaData, okria, okriaData } from '../../test/invented';
import { readFiles, siteOf } from '../../tools/site';
import { createHash } from 'node:crypto';
import { channelsAt, keyOf, linkOf, sha256 } from './channels';
import { makeCountry, type Channel } from './country';

const site = siteOf(readFiles());
const at = (lat: number, lon: number): string[] =>
  (channelsAt({ lat, lon }, site, names) ?? []).map(
    ({ name, region }) => `#${name} ${String(region)}`,
  );

describe('the examples of chapter 09', () => {
  it('offers the city’s channel in its kommune beyond its radius: inside either (CHAN-23)', () => {
    // Misvær, in Bodø kommune, some 30 km from the city.
    expect(at(67.117, 15.0)).toContain('#bodo no-bodo');
    // Arna, in Bergen kommune.
    expect(at(60.42, 5.47)).toContain('#bergen no-bergen');
  });

  it.each([
    [
      'Bergen',
      60.3975,
      5.3245,
      '#europe europe, #norge no, #vestlandet no-vest, #vestland no-46, #bergen no-bergen, #test no-vest, #bot no-vest, #askoy no-4627',
    ],
    [
      'Oslo',
      59.9139,
      10.7522,
      '#europe europe, #norge no, #ostlandet no-ost, #oslo no-oslo, #test no-ost, #bot no-ost, #akershus no-32, #buskerud no-33',
    ],
    [
      'Malmö',
      55.605,
      13.0038,
      '#europe europe, #sverige se, #skane se12, #malmo se-malmo, #lund se-lund, #test se12, #bot se12, #burlov se1231, #lomma se1262, #danmark dk, #oresund oresund, #dk-kbh dk-kbh, #dk-sjaelland dk-sjl',
    ],
    [
      'Odense',
      55.4,
      10.39,
      '#europe europe, #danmark dk, #dk dk, #test dk-fyn, #ping dk-fyn, #dk-fyn dk-fyn, #dk-fyn-odense dk-fyn-odense',
    ],
  ])('%s', (_, lat, lon, offered) => {
    expect(at(lat, lon).join(', ')).toBe(offered);
  });
});

describe('the rules, at Ōkai in Moana', () => {
  const note = { en: 'The motu' };
  const roam = { en: 'Add it again elsewhere' };
  const channels: Channel[] = [
    { name: 'moana', region: 'xa', label: 'Moana' },
    { name: 'everyone', region: null },
    { every: 'motu', note },
    { name: 'talanoa', yourOwn: 'motu', roam },
    { name: 'plane', region: 'xaa' },
    { name: 'okria', region: 'xb' },
    { name: 'everyone', region: 'xa' },
  ];
  const site = {
    countries: [makeCountry({ ...moana, channels }, moanaData), makeCountry(okria, okriaData)],
    airports,
    defaults,
  };
  const offered = channelsAt({ lat: 0.2, lon: 179.75 }, site, {
    'xa-s': 'tonga',
    'xa-n': 'tokelau',
  });

  it('gives each kind, in order, and the neighbours after (CHAN-01, CHAN-03 to CHAN-05)', () => {
    expect(offered?.map(({ name, region }) => [name, region])).toEqual([
      ['moana', 'xa'],
      ['everyone', null],
      ['tonga', 'xa-s'],
      ['talanoa', 'xa-s'],
      ['tokelau', 'xa-n'],
    ]);
  });

  it('offers nothing where its region is not carried, nor for an airport (CHAN-06, CHAN-10)', () => {
    expect(offered?.map(({ name }) => name)).not.toContain('okria');
    expect(offered?.map(({ name }) => name)).not.toContain('plane');
  });

  it('offers a name once, the first (CHAN-08)', () => {
    expect(offered?.filter(({ name }) => name === 'everyone')).toEqual([
      { name: 'everyone', region: null, country: 'xa' },
    ]);
  });

  it('shows the label, note, advice for visitors and a neighbour’s distance (CHAN-09)', () => {
    expect(offered?.[0]).toEqual({ name: 'moana', region: 'xa', country: 'xa', label: 'Moana' });
    expect(offered?.[2]).toEqual({ name: 'tonga', region: 'xa-s', country: 'xa', note });
    expect(offered?.[3]).toEqual({ name: 'talanoa', region: 'xa-s', country: 'xa', roam });
    expect(offered?.[4]).toMatchObject({ name: 'tokelau', note });
    expect(offered?.[4]?.km).toBeCloseTo(22, 0);
  });

  it('offers none where no country holds the place', () => {
    expect(channelsAt({ lat: 0.5, lon: 180.5 }, site, {})).toBeNull();
  });
});

describe('the codes', () => {
  it('give the key of MeshCore’s documentation, and Bergen’s (CHAN-40)', () => {
    expect(keyOf('test')).toBe('9cd8fcf22a47333b591d96a2b848b73f');
    expect(keyOf('bergen')).toBe('1ca824b46cd39bf4059f2fdf2f2b51fd');
  });

  it('hash as SHA-256 does, at every length about the blocks’ ends', () => {
    for (let length = 0; length < 200; length++) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 131 + length) % 256);
      const expected = createHash('sha256').update(bytes).digest('hex');
      expect(Buffer.from(sha256(bytes)).toString('hex')).toBe(expected);
    }
  });

  it('give the link, with its region or without (CHAN-41 to CHAN-44)', () => {
    const key = '1ca824b46cd39bf4059f2fdf2f2b51fd';
    const bare = `meshcore://channel/add?name=%23bergen&secret=${key}`;
    expect(linkOf('bergen', key, 'no-bergen')).toBe(`${bare}&region_scope=no-bergen`);
    expect(linkOf('bergen', key, 'no-bergen', false)).toBe(bare);
    expect(linkOf('bergen', key, null)).toBe(bare);
    expect(linkOf('a', key, 'x$y')).toContain('&region_scope=x%24y');
  });
});

describe('a place in Moana near Okria', () => {
  const note = { en: 'The kraj' };
  const okriaChannels: Channel[] = [
    { name: 'okria', region: 'xb' },
    { every: 'kraj', note },
  ];
  const moanaChannels: Channel[] = [
    { name: 'first', firstOf: ['xa-zz', 'xa-n', 'xa-s'] },
    { name: 'okria', region: 'xb' },
  ];
  const site = {
    countries: [
      makeCountry({ ...moana, channels: moanaChannels }, moanaData),
      makeCountry({ ...okria, channels: okriaChannels }, okriaData),
    ],
    airports,
    defaults,
  };
  const offered = channelsAt({ lat: 0.2, lon: -179.65 }, site, { 'xb-k1': 'kraj-one' });

  it('gives a firstOf the first carried, with a neighbour’s distance (CHAN-02, CHAN-09)', () => {
    expect(offered?.[0]).toMatchObject({ name: 'first', region: 'xa-n' });
    expect(offered?.[0]?.km).toBeGreaterThan(0);
  });

  it('gives the other country’s own channel, then the names its every gives (CHAN-07, CHAN-08)', () => {
    expect(offered?.map(({ name, region, country }) => [name, region, country])).toEqual([
      ['first', 'xa-n', 'xa'],
      ['okria', 'xb', 'xa'],
      ['kraj-one', 'xb-k1', 'xb'],
    ]);
    expect(offered?.[2]).toMatchObject({ note });
  });
});
