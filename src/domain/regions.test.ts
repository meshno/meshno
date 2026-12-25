import { describe, expect, it } from 'vitest';
import defaults from '../../countries/defaults.json';
import meshguide from '../../test/meshguide.json';
import { airports, index, moana, moanaData, okria, okriaData, square } from '../../test/invented';
import { readFiles, siteOf } from '../../tools/site';
import { makeCountry, type CountryData, type CountryFile } from './country';
import type { Place, Position } from './geo';
import {
  asTree,
  knownRegions,
  levelShown,
  limitSettings,
  locate,
  regionsAt,
  regionsNamed,
  toLoad,
  wrongLimits,
  type Limits,
  type Site,
} from './regions';

const xa = makeCountry(moana, moanaData);
const xb = makeCountry(okria, okriaData);
const site: Site = { countries: [xa, xb], airports, defaults };

const vaitu = { lat: 0.2, lon: 179.75 };
const border = { lat: 0.2, lon: -179.65 };
const malgrad = { lat: 0.2, lon: -179.3 };

function at(place: Place, limits?: Limits, where = site) {
  return regionsAt(place, where, limits) ?? [];
}

function names(place: Place, limits?: Limits, where = site): string[] {
  return at(place, limits, where).map(({ name }) => name);
}

function only(file: CountryFile, data: CountryData): Site {
  return { ...site, countries: [makeCountry(file, data)] };
}

describe('where a place is', () => {
  it('is the area that holds it (ZONE-02)', () => {
    expect(locate(vaitu, site)).toMatchObject({ country: xa, home: { code: '01' } });
    expect(locate(malgrad, site)).toMatchObject({ country: xb, home: { code: '1' } });
  });

  it('is else the territory, and its nearest area (ZONE-03)', () => {
    expect(locate({ lat: 0.2, lon: 179.52 }, site)).toMatchObject({
      country: xa,
      home: { code: '01' },
    });
  });

  it('is the territory however far its areas are (ZONE-03)', () => {
    const wide = { ...moanaData, territory: square(170, -5, 180.6, 5) };
    expect(locate({ lat: 0.2, lon: 171 }, only(moana, wide))?.home.code).toBe('01');
  });

  it('is the first of areas that are equally near, by any rounding (ZONE-03)', () => {
    // All that is east of the corner that the two share is as near to both.
    const corner: Position = [10.00001, 60.00007];
    const one: Position[] = [corner, [9.99953, 60.00031], [9.99871, 60.00003]];
    const two: Position[] = [corner, [9.99871, 60.00003], [9.99929, 59.99943]];
    const zones = {
      motu: [],
      vanua: [one, two].map((ring, i) => ({ code: String(i), name: 'x', area: [[ring]] })),
    };
    const where = only(moana, { territory: square(9, 59, 11, 61), zones });
    for (let i = 0; i < 1000; i++) {
      const place = { lat: 60.00007 + (i % 7) * 1e-6, lon: 10.1 + i * 1.3e-4 };
      expect(locate(place, where)?.home.code).toBe('0');
    }
  });

  it('is else within the gap (ZONE-04)', () => {
    expect(locate({ lat: 0.2, lon: -179.09 }, site)).toMatchObject({
      country: xb,
      home: { code: '1' },
    });
  });

  it('is else refused, and nothing is suggested (ZONE-05)', () => {
    for (const place of [
      { lat: 0.2, lon: -179.05 },
      { lat: 60, lon: 5 },
      { lat: NaN, lon: NaN },
      { lat: 0.2, lon: 539.75 },
      { lat: 0.2, lon: -180.25 },
    ]) {
      expect(locate(place, site)).toBeNull();
      expect(regionsAt(place, site)).toBeNull();
      expect(limitSettings(place, site)).toEqual([]);
    }
  });

  it('is the first in the index where two areas or territories hold it (ZONE-06)', () => {
    const both = { lat: 0.85, lon: -179.5 };
    expect(locate(both, site)?.country).toBe(xa);
    expect(locate(both, { ...site, countries: [xb, xa] })?.country).toBe(xb);
    const twin = makeCountry({ ...okria, id: 'xc' }, okriaData);
    expect(locate(malgrad, { ...site, countries: [twin, xb] })?.country).toBe(twin);
  });

  it('is an area before a territory, whatever the order (ZONE-02)', () => {
    const wide = makeCountry(moana, { ...moanaData, territory: square(179, -1, 181.5, 1) });
    expect(locate(malgrad, { ...site, countries: [wide, xb] })?.country).toBe(xb);
  });

  it('is not in the area whose hole it is in (ZONE-07)', () => {
    const lagoon = { lat: 0.6, lon: -179.8 };
    expect(locate(lagoon, site)?.home.code).toBe('04'); // By the territory.
    const noTerritory = { ...moanaData, territory: square(178, 5, 179, 6) };
    expect(locate(lagoon, only(moana, noTerritory))).toBeNull();
  });
});

describe('what a place carries', () => {
  it('is in order, with what each hangs under and why (ZONE-20 to ZONE-33)', () => {
    expect(
      at(vaitu).map(({ name, under, level, why }) => [
        name,
        under,
        level,
        why.kind,
        'km' in why ? Number(why.km.toFixed(2)) : null,
      ]),
    ).toEqual([
      ['xa', null, 'country', 'inside', null],
      ['xa-s', 'xa', 'motu', 'inside', null],
      ['xa-n', 'xa', 'motu', 'near', 22.24],
      ['xa-01', 'xa-s', 'vanua', 'inside', null],
      ['p1', 'xa', 'post', 'inside', null],
      ['p2', 'xa', 'post', 'near', 1.11],
      ['ta', 'xa', 'tapu', 'inside', null],
      ['ti', 'xa', 'tapu', 'inside', null],
      ['vai', 'xa', 'koro', 'inside', null],
      ['nuku', 'xa', 'koro', 'point', 5.56],
      ['xaa', 'xa', 'waqa', 'closest', 38.92],
    ]);
  });

  it('starts with the always regions, and the country under its parent (ZONE-26, ZONE-29)', () => {
    expect(
      at(malgrad, { border: 0 }).map(({ name, under, why }) => [name, under, why.kind]),
    ).toEqual([
      ['xp', null, 'always'],
      ['xb', 'xp', 'inside'],
      ['xb-k1', 'xb', 'inside'],
      ['xb-k2', 'xb', 'near'],
      ['xb-1', 'xb-k1', 'inside'],
      ['xb-2', 'xb-k2', 'near'],
      ['xbb', 'xb', 'closest'],
    ]);
  });

  it('hangs an always region under its own parent, and takes the first of one name (ZONE-28, ZONE-29)', () => {
    const always = [
      { region: 'xp', name: { en: 'The Ocean' } },
      { region: 'xq', parent: 'xp', name: { en: 'The Deep' } },
      { region: 'xq', name: { en: 'Again' } },
    ];
    const where = only({ ...okria, always }, okriaData);
    expect(
      at(malgrad, { border: 0 }, where)
        .slice(0, 2)
        .map(({ name, under, title }) => [name, under, title]),
    ).toEqual([
      ['xp', null, { en: 'The Ocean' }],
      ['xq', 'xp', { en: 'The Deep' }],
    ]);
  });

  it('is only the home area and its groups on a level that does not overlap (ZONE-12)', () => {
    const data = structuredClone(moanaData);
    data.zones.vanua?.push({ code: '05', name: 'Over it', area: square(179.6, 0, 180, 0.4) });
    const carried = names(vaitu, { levels: { xa: { vanua: 0 } } }, only(moana, data));
    expect(carried).toContain('xa-01');
    expect(carried).not.toContain('xa-05');
  });

  it('counts the members of a zone as the zone (ZONE-21)', () => {
    expect(names({ lat: 0.17, lon: 179.75 })).not.toContain('xa-n'); // 25.6 km from its nearest.
    expect(names({ lat: 0.18, lon: 179.75 })).toContain('xa-n'); // 24.5 km.
  });

  it('counts the point for a radius, not the members (ZONE-22)', () => {
    const far = { lat: 0.01, lon: 179.99 }; // 30 km from Vai, in a land that is in it.
    const inside = at(far).find(({ name }) => name === 'vai');
    expect(inside?.why).toEqual({ kind: 'inside' });
    expect(names({ lat: 0.2, lon: -179.99 })).not.toContain('vai'); // 23.4 km, the limit is 20.
    expect(names({ lat: 0.2, lon: -179.999 })).not.toContain('nuku');
  });

  it('puts zones it is inside that have a point by their distance (ZONE-27)', () => {
    const towns = at({ lat: 0.25, lon: 179.76 }).filter(({ level }) => level === 'koro');
    expect(towns.map(({ name }) => name)).toEqual(['nuku', 'vai']);
  });

  it('measures a zone beside from border to border (ZONE-24)', () => {
    const posts = (limits?: Limits) =>
      at({ lat: 0.2, lon: 179.9 }, limits)
        .filter(({ level }) => level === 'post')
        .map(({ name }) => name);
    expect(posts()).toEqual(['p2', 'p1']);
    expect(posts({ levels: { xa: { post: 6 } } })).toEqual(['p2', 'p1', 'p3']);
    expect(posts({ levels: { xa: { post: 0 } } })).toEqual(['p2']);
    expect(names({ lat: 0.6, lon: 179.9 })).not.toContain('p2'); // In no round.
  });

  it('counts the group of the area it is in as beside it (ZONE-24)', () => {
    const file = structuredClone<CountryFile>(moana);
    const post = file.levels.find(({ id }) => id === 'post');
    if (!post) throw new Error('no post');
    post.join = [{ rule: 'beside', of: 'round', km: 'beside' }];
    const posts = at(vaitu, {}, only(file, moanaData)).filter(({ level }) => level === 'post');
    expect(posts.map(({ name }) => name)).toEqual(['p1', 'p2']);
  });

  it('is inside the groups of its groups (ZONE-20)', () => {
    const data = structuredClone(moanaData);
    data.zones.motu?.push({ code: 'all', name: 'All' });
    const south = data.zones.motu?.find(({ code }) => code === 's');
    if (!south) throw new Error('no s');
    south.in = { motu: ['all'] };
    const all = at(vaitu, {}, only(moana, data)).find(({ name }) => name === 'xa-all');
    expect(all?.why).toEqual({ kind: 'inside' });
  });

  it('takes the nearest point of its own level where no list is named (ZONE-23)', () => {
    const file = structuredClone<CountryFile>(moana);
    const town = file.levels.find(({ id }) => id === 'koro');
    if (!town) throw new Error('no koro');
    town.join = [{ rule: 'nearest' }];
    const towns = at({ lat: 0.21, lon: 179.75 }, {}, only(file, moanaData)).filter(
      ({ level }) => level === 'koro',
    );
    expect(towns.map(({ name, why }) => [name, why.kind])).toEqual([['nuku', 'closest']]);
  });

  it('hangs a zone under the country where the parent is not carried (ZONE-29)', () => {
    const nearNorth = { lat: 0.37, lon: 179.75 }; // 3.3 km from 03, which is in xa-n.
    const under = (limits?: Limits) =>
      at(nearNorth, limits).find(({ name }) => name === 'xa-03')?.under;
    expect(under()).toBe('xa-n');
    expect(under({ levels: { xa: { motu: 0 } } })).toBe('xa');
  });

  it('puts parents first and lists nothing twice, all over (ZONE-28, ZONE-30)', () => {
    for (let lat = -0.25; lat < 1.1; lat += 0.073) {
      for (let lon = 179.4; lon < 181; lon += 0.037) {
        const regions = at({ lat, lon: lon > 180 ? lon - 360 : lon });
        const carried = regions.map(({ name }) => name);
        expect(new Set(carried).size).toBe(carried.length);
        regions.forEach(({ under }, position) => {
          if (under !== null) expect(carried.slice(0, position)).toContain(under);
        });
      }
    }
  });
});

describe('across a border', () => {
  it('carries the other country and its zones within the limits (ZONE-40, ZONE-41)', () => {
    const across = at(border).filter(({ country }) => country === 'xb');
    expect(
      across.map(({ name, under, why }) => [
        name,
        under,
        why.kind,
        'km' in why ? Number(why.km.toFixed(1)) : null,
      ]),
    ).toEqual([
      ['xb', null, 'near', 16.7], // xp is not carried (ZONE-44).
      ['xb-k1', 'xb', 'near', 16.7],
      ['xb-1', 'xb-k1', 'near', 16.7],
    ]);
    expect(names(border).slice(-3)).toEqual(['xb', 'xb-k1', 'xb-1']);
  });

  it('goes the other way too, by the limit of the country across (ZONE-43)', () => {
    const place = { lat: 0.2, lon: -179.36 }; // 26.7 km from Moana, whose limit is 30.
    expect(names(place)).toContain('xa');
    expect(names(place)).not.toContain('xa-02'); // Its own limit for a land is 5.
    expect(names(place, { border: 26 })).not.toContain('xa');
    expect(names(border, { border: 16 })).not.toContain('xb'); // 16.7 km.
    expect(names(border, { border: 0 })).not.toContain('xb');
  });

  it('puts the nearest first on each level (ZONE-41)', () => {
    const north = { lat: 0.6, lon: -179.65 };
    const shires = at(north, { border: 40 }).filter(({ level }) => level === 'kraj');
    expect(shires.map(({ name }) => name)).toEqual(['xb-k2', 'xb-k1']);
  });

  it('keeps the order of the levels, not of abroad, and no level without a tag (ZONE-13, ZONE-41)', () => {
    const levels = (file: CountryFile) =>
      at(
        { lat: 0.2, lon: -179.36 },
        { levels: { xa: { vanua: 30, motu: 30 } } },
        {
          ...site,
          countries: [makeCountry(file, moanaData), xb],
        },
      )
        .filter(({ country }) => country === 'xa')
        .map(({ name, level }) => [name, level]);
    const abroad = { ...moana.abroad, levels: ['round', 'vanua', 'motu'] };
    expect(levels({ ...moana, abroad })).toEqual([
      ['xa', 'country'],
      ['xa-s', 'motu'],
      ['xa-02', 'vanua'],
    ]);
  });

  it('turns a level across off with its limit (ZONE-41, ZONE-51)', () => {
    const carried = names(border, { levels: { xb: { kraj: 0 } } });
    expect(carried).toContain('xb-1');
    expect(carried).not.toContain('xb-k1');
  });

  it('carries nothing across from a country whose own limit is 0 (ZONE-43)', () => {
    const closed = makeCountry({ ...moana, abroad: { ...moana.abroad, km: 0 } }, moanaData);
    const where = { ...site, countries: [closed, xb] };
    expect(names(border, {}, where)).not.toContain('xb');
    expect(names(border, { border: 25 }, where)).not.toContain('xb');
    expect(names(malgrad, {}, where)).not.toContain('xa');
  });

  it('hangs the other country under a region the place does carry (ZONE-29)', () => {
    const shared = { ...moana, always: okria.always };
    const where = { ...site, countries: [makeCountry(shared, moanaData), xb] };
    const regions = at(border, {}, where);
    expect(regions.filter(({ name }) => name === 'xp')).toHaveLength(1);
    expect(regions.find(({ name }) => name === 'xb')?.under).toBe('xp');
  });

  it('puts the nearest of several countries first (ZONE-42)', () => {
    const farther = { ...okria, id: 'xc', tag: 'xc' };
    const xc = makeCountry(farther, {
      territory: square(-179.45, 0, -179.4, 0.1),
      zones: { okres: [{ code: '9', name: 'Far', area: square(-179.45, 0, -179.4, 0.1) }] },
    });
    const where = { ...site, countries: [xc, xa, xb] };
    const countries = at(border, {}, where).filter(({ level }) => level === 'country');
    expect(countries.map(({ name }) => name)).toEqual(['xa', 'xb', 'xc']);
  });
});

describe('limits', () => {
  it('are those the country names, the border, and those across (ZONE-50 to ZONE-52)', () => {
    const changed = { border: 40, levels: { xa: { motu: 38 } } };
    expect(
      limitSettings(border, site, changed).map((limit) => [
        limit.country,
        limit.level,
        limit.km,
        limit.default,
        limit.max,
        limit.advisedAgainst,
      ]),
    ).toEqual([
      ['xa', 'motu', 38, 25, 300, true],
      ['xa', 'vanua', 5, 5, 300, false],
      ['xa', 'post', 2, 2, 25, false],
      ['xa', null, 40, 30, 300, false],
      ['xb', 'kraj', 50, 50, 300, false],
    ]);
    const noneInReach = limitSettings(vaitu, site).map(({ country }) => country);
    expect(noneInReach).not.toContain('xb');
  });

  it('are refused where they are out of range or not the place’s (ZONE-50, ZONE-51)', () => {
    const wrong = (limits: Limits) => wrongLimits(vaitu, site, limits);
    expect(wrong({ border: 0, levels: { xa: { motu: 300, post: 25 } } })).toEqual([]);
    expect(wrong({ border: 300.1 })).toEqual(['border']);
    expect(wrong({ border: NaN, levels: { xa: { post: 25.1, motu: -1 } } })).toEqual([
      'border',
      'xa.post',
      'xa.motu',
    ]);
    expect(wrong({ levels: { xa: { koro: 5 }, xb: { kraj: 5 } } })).toEqual(['xa.koro', 'xb.kraj']);
    expect(wrongLimits(border, site, { levels: { xb: { kraj: 5 } } })).toEqual([]);
    expect(wrong({ levels: { zz: { motu: 5 } } })).toEqual(['zz.motu']);
    expect(wrongLimits(vaitu, site, null)).toEqual(['limits']);
    expect(wrongLimits(vaitu, site, { levels: null })).toEqual(['levels']);
    expect(wrongLimits(vaitu, site, { levels: { xa: null } })).toEqual(['xa']);
    expect(wrongLimits(vaitu, site, { border: '5' })).toEqual(['border']);
  });

  it('do not change where the country names none (ZONE-50)', () => {
    expect(names(vaitu, { levels: { xa: { koro: 0 } } })).toContain('nuku');
  });

  it('can be below 1 km, and hold what is exactly that far (ZONE-21, ZONE-40)', () => {
    const near = { lat: 0.2, lon: -179.505 }; // 0.56 km from Okria.
    const [across] = at(near).filter(({ name }) => name === 'xb');
    const km = across && 'km' in across.why ? across.why.km : NaN;
    expect(km).toBeCloseTo(0.556, 3);
    expect(names(near, { border: 0.6 })).toContain('xb');
    expect(names(near, { border: km })).toContain('xb');
    expect(names(near, { border: 0.5 })).not.toContain('xb');
  });

  it('have no border where the country has none (ZONE-43)', () => {
    const closed = makeCountry({ ...moana, abroad: { ...moana.abroad, km: 0 } }, moanaData);
    const settings = limitSettings(vaitu, { ...site, countries: [closed, xb] });
    expect(settings.map(({ level }) => level)).not.toContain(null);
  });

  it('take in more and less (ZONE-21, ZONE-51)', () => {
    expect(names(vaitu, { levels: { xa: { vanua: 28 } } })).toContain('xa-02'); // 27.8 km.
    expect(names(vaitu, { levels: { xa: { motu: 0 } } })).not.toContain('xa-n');
    expect(names(vaitu, { levels: { xa: { motu: 0 } } })).toContain('xa-s');
  });
});

describe('a zone in several others (ZONE-21)', () => {
  // A round of both lands of the south, and of the one north of it.
  const spread = { code: '99', name: 'Spread', area: square(179.6, 0, 180.4, 0.8) };
  const groups = { vanua: ['01', '02', '03'] };
  const round = [...(moanaData.zones.round ?? []), { ...spread, in: groups }];
  const data = { ...moanaData, zones: { ...moanaData.zones, round } };

  it('does not bring those nearer that have an area, nor their groups', () => {
    const file = {
      ...moana,
      levels: moana.levels.map((level) =>
        level.id === 'round' ? { ...level, overlaps: false } : level,
      ),
    };
    const where = { ...site, countries: [makeCountry(file, data), xb] };
    const bare = { ...site, countries: [makeCountry(file, moanaData), xb] };
    for (const limits of [{}, { levels: { xa: { vanua: 25, motu: 40 } } }]) {
      const without = at(vaitu, limits, bare).map(({ name, why }) => [name, why]);
      expect(at(vaitu, limits, where).map(({ name, why }) => [name, why])).toEqual(without);
    }
    expect(names(malgrad, { border: 100 }, where)).toEqual(names(malgrad, { border: 100 }, bare));
  });
});

describe('airports', () => {
  it('give exactly one, the closest open one, also of no supported country (ZONE-61)', () => {
    const codes = (place: Place) =>
      at(place)
        .filter(({ level }) => level === 'waqa')
        .map(({ name }) => name);
    expect(codes(vaitu)).toEqual(['xaa']); // The retired xcc is closer.
    expect(codes({ lat: 0.99, lon: 179.51 })).toEqual(['xdd']);
    expect(codes(border)).toEqual(['xaa']);
    const twin: typeof airports = [
      { code: 'xbz', name: 'First', point: [180.1, 0.2] },
      ...airports.filter(({ code }) => code === 'xaa'),
    ];
    const [first] = at(vaitu, {}, { ...site, airports: twin }).filter(
      ({ level }) => level === 'waqa',
    );
    expect(first?.name).toBe('xbz');
  });
});

describe('loading (ZONE-65)', () => {
  it('is only of countries whose box holds the place or is in reach', () => {
    const ids = (place: Place, limits?: Limits) => toLoad(place, index, limits).map(({ id }) => id);
    expect(ids(vaitu)).toEqual(['xa']);
    expect(ids(vaitu, { border: 100 })).toEqual(['xa', 'xb']);
    expect(ids(border)).toEqual(['xa', 'xb']);
    expect(ids({ lat: 60, lon: 5 })).toEqual([]);
  });

  it('gives the same answer as loading all', () => {
    for (const limits of [{}, { border: 0 }, { border: 60 }]) {
      for (let lon = 178.7; lon < 182; lon += 0.017) {
        const place = { lat: 0.31, lon: lon > 180 ? lon - 360 : lon };
        const ids = toLoad(place, index, limits).map(({ id }) => id);
        const countries = site.countries.filter(({ file }) => ids.includes(file.id));
        expect(regionsAt(place, { ...site, countries }, limits)).toEqual(
          regionsAt(place, site, limits),
        );
      }
    }
  });
});

describe('a country is added or removed by its files alone (ZONE-67, CTRY-31)', () => {
  it('and no other country’s answer changes', () => {
    const alone = { ...site, countries: [xa] };
    expect(regionsAt(vaitu, alone)).toEqual(regionsAt(vaitu, site));
    expect(regionsAt(malgrad, alone)).toBeNull();
    expect(at(border, {}, alone)).toEqual(at(border).filter(({ country }) => country === 'xa'));
  });
});

describe('regions found by name, to be drawn (MAP-37)', () => {
  it('gives each name the site has once, with its ground, and leaves the others out', () => {
    const found = regionsNamed(new Set(['xa-n', 'xa', 'nowhere']), site);
    expect(found.map(({ name }) => name).sort()).toEqual(['xa', 'xa-n']);
    expect(found.find(({ name }) => name === 'xa-n')?.zone).not.toBeNull();
    expect(found.find(({ name }) => name === 'xa')?.zone).toBeNull();
  });
});

describe('what a region name is (ZONE-75, ZONE-76)', () => {
  const known = knownRegions(site);

  it.each([
    ['xa', { country: 'xa', level: 'country', title: moana.names }],
    ['xp', { country: 'xb', level: 'always', title: { en: 'The Ocean' } }],
    ['xa-n', { country: 'xa', level: 'motu', title: 'Ōkai' }],
    ['xb-2', { country: 'xb', level: 'okres', title: 'Вышград' }],
    ['xcc', { country: 'xa', level: 'waqa', title: 'Closed' }], // Retired (ZONE-62).
  ])('%s is known', (name, region) => {
    expect(known.get(name)).toEqual({ name, ...region });
  });

  it.each(['10', 'XA', 'someone'])('%s is not', (name) => {
    expect(known.has(name)).toBe(false);
  });
});

describe('real examples', () => {
  const real = siteOf(readFiles());
  const tree = (place: Place) => at(place, {}, real).map(({ name, under }) => [name, under]);

  it('lists each under the one it hangs under (UI-44)', () => {
    const gauldal = { lat: 62.74421, lon: 10.7419 };
    const listed = asTree(at(gauldal, {}, real)).map(({ region, depth }) => [region.name, depth]);
    expect(listed).toEqual([
      ['europe', 0],
      ['eu', 1],
      ['no', 1],
      ['no-midt', 2],
      ['no-ost', 2],
      ['no-50', 2],
      ['no-5027', 3],
      ['no-34', 2],
      ['rrs', 2],
    ]);
  });

  it('Bryggen in Bergen', () => {
    const bryggen = { lat: 60.3975, lon: 5.3245 };
    expect(tree(bryggen)).toEqual([
      ['europe', null],
      ['eu', 'europe'],
      ['no', 'europe'],
      ['no-vest', 'no'],
      ['no-46', 'no'],
      ['no-4601', 'no-46'],
      ['no-4627', 'no-46'],
      ['no-bergen', 'no'],
      ['bgo', 'no'],
    ]);
    const askoy = at(bryggen, {}, real).find(({ name }) => name === 'no-4627');
    expect(askoy).toMatchObject({ title: 'Askøy', why: { kind: 'near' } });
    expect(askoy?.why).toHaveProperty('km', expect.closeTo(4.2, 1));
  });

  it('Stockholm', () => {
    expect(tree({ lat: 59.3293, lon: 18.0686 })).toEqual([
      ['europe', null],
      ['eu', 'europe'],
      ['se', 'europe'],
      ['se01', 'se'],
      ['se0180', 'se01'],
      ['se0182', 'se01'],
      ['se0184', 'se01'],
      ['se0186', 'se01'],
      ['se-stockholm', 'se'],
      ['bma', 'se'],
    ]);
  });

  it('Malmö, across the border', () => {
    expect(tree({ lat: 55.605, lon: 13.0038 }).slice(-4)).toEqual([
      ['dk', 'europe'],
      ['oresund', 'dk'],
      ['dk-kbh', 'dk'],
      ['dk-sjl', 'dk'],
    ]);
  });

  it('Bornholm does not carry Skåne', () => {
    expect(names({ lat: 55.1, lon: 14.7 }, {}, real)).toContain('dk-bhm');
    expect(names({ lat: 55.1, lon: 14.7 }, {}, real)).not.toContain('se12');
  });

  it.each([
    ['Helsinki', 60.1841, 24.9497, 'europe eu fi fi-18 fi-091 hel'],
    ['Tornio', 65.848, 24.146, 'europe eu fi fi-10 fi-851 kem se se25 se2583'],
  ])('%s, and what comes across the border', (_, lat, lon, expected) => {
    expect(names({ lat, lon }, {}, real).join(' ')).toBe(expected);
  });

  it('Haparanda has an airport in Finland', () => {
    expect(names({ lat: 65.84, lon: 24.13 }, {}, real)).toContain('kem');
  });

  it.each([
    ['London', 51.5, -0.12],
    ['Tallinn', 59.437, 24.7536],
    ['the North Sea', 57, 3],
  ])('%s is refused', (_, lat, lon) => {
    expect(real.countries).not.toEqual([]);
    expect(locate({ lat, lon }, real)).toBeNull();
  });

  it('is the nearest kommune at sea (ZONE-03)', () => {
    expect(locate({ lat: 60, lon: 4.8 }, real)?.home.name).toBe('Austevoll');
  });

  it('gives what meshguide.dk gives, and only the airport and border regions beyond it (CTRY-83)', () => {
    const inDenmark = meshguide.filter((place) => locate(place, real)?.country.file.id === 'dk');
    expect(inDenmark).toHaveLength(194); // The others are at sea, outside the territory.
    for (const { regions, ...place } of inDenmark) {
      const given = at(place, {}, real);
      const theirs = regions.filter((name) => name !== 'se12');
      const levels = ['omrade', 'postnr1', 'postnr2', 'postnr3', 'postnr4'];
      const ours = given.filter(({ country, level }) => country === 'dk' && levels.includes(level));
      expect(ours.map(({ name }) => name).sort()).toEqual([...theirs].sort());
      const beyond = given.filter((region) => !ours.includes(region) && region.country === 'dk');
      expect(beyond.map(({ level }) => level)).toEqual(['always', 'always', 'country', 'lufthavn']);
    }
  });
});

describe('levelShown', () => {
  it('says the level unless the name has it, in any case (UI-44)', () => {
    expect(levelShown('Copenhagen Kastrup Airport', 'airport')).toBe('');
    expect(levelShown('Bergen Airport, Flesland', 'airport')).toBe('');
    expect(levelShown('Malmö', 'municipality')).toBe('municipality');
  });
});
