import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { moana, moanaData, moanaPlaces } from '../../test/invented';
import { readFiles, siteOf } from '../../tools/site';
import { makeCountry, type CountryFile, type ListedPlace } from './country';
import type { Place } from './geo';
import {
  headingOf,
  moreOf,
  nameStart,
  partOf,
  piecesOf,
  placeName,
  repeaterName,
  suggestPart,
} from './names';
import { locate, type Location, type Site } from './regions';

const real = siteOf(readFiles());

function located(place: Place, site: Site): Location {
  const location = locate(place, site);
  if (!location) throw new Error('refused');
  return location;
}

describe('real examples (CTRY-50 to CTRY-53)', () => {
  it.each<[string, number, number, string, string]>([
    ['Ulriken', 60.3775, 5.387, 'NO-5014 Lægdene', 'NO-5014'],
    ['Oslo', 59.9139, 10.7522, 'NO-0184 Grønland', 'NO-0184'],
    ['Bodø', 67.2827, 14.3751, 'NO-8006 Vestbyen', 'NO-8006'],
    ['Stockholm', 59.326, 18.1035, 'SE0180-Djurgårdsstaden', 'SE0180'],
    ['Strömstad', 59.02, 11.335, 'SE1486', 'SE1486'],
    ['Os', 62.4892, 11.1548, 'NO-2550', 'NO-2550'],
    ['Stevns', 55.2917, 12.2329, 'DK_4653_KARISE', 'DK_4653'],
    ['Odense', 55.4, 10.39, 'DK_5000_ODENSE', 'DK_5000'],
    ['Bornholm', 55.1, 14.7, 'DK_3700_RØNNE', 'DK_3700'],
  ])('%s', (_, lat, lon, name, start) => {
    const place = { lat, lon };
    const location = located(place, real);
    const file = new URL(
      `../../countries/${location.country.file.id}/places.json`,
      import.meta.url,
    );
    const places = JSON.parse(readFileSync(file, 'utf8')) as ListedPlace[];
    expect(nameStart(place, location)).toBe(start);
    const part = suggestPart(place, location, places, real.defaults);
    if (part !== '')
      expect(
        piecesOf(part, place, location)
          .map(({ text }) => text)
          .join(''),
      ).toBe(name);
    expect(repeaterName(part, place, location).name).toBe(name);
  });

  it('are described by the levels of the country (CTRY-40)', () => {
    const ulriken = { lat: 60.3775, lon: 5.387 };
    const names = placeName(located(ulriken, real));
    expect(names).toEqual(['Bergen', 'Vestland', { en: 'Norway', nb: 'Norge' }]);
    const more = moreOf(located(ulriken, real)).map(({ level, name }) => [level.id, name]);
    expect(more).toEqual([
      ['fylke', 'Vestland'],
      ['landsdel', 'Vestlandet'],
    ]);
  });

  it.each([
    [60.3775, 5.387, 'Bergen'],
    [57.6348, 18.2948, 'Gotland'],
  ])('%f, %f is headed %s (CTRY-60)', (lat, lon, heading) => {
    const place = { lat, lon };
    expect(headingOf(place, located(place, real), [], real.defaults)).toBe(heading);
  });
});

describe('a name', () => {
  const { defaults } = real;
  const place = { lat: 0.2, lon: 179.75 };
  const site = (file: CountryFile): Site => ({
    countries: [makeCountry(file, moanaData)],
    airports: [],
    defaults,
  });
  const named = (change: Partial<CountryFile['naming']>): CountryFile => ({
    ...moana,
    naming: { ...moana.naming, ...change },
  });
  const here = located(place, site(moana));
  const listed = moanaPlaces as ListedPlace[];

  it('has spaces at the ends removed, and several made one (SET-50)', () => {
    expect(repeaterName('  Vai   Iti ', place, here)).toEqual({
      name: 'XA-01 Vai Iti',
      problems: [],
    });
  });

  it('has a place part, or is not sent (CTRY-52, CTRY-55)', () => {
    expect(repeaterName('  ', place, here)).toEqual({ name: 'XA-01', problems: ['no place'] });
  });

  it('is in capitals where the country says so (CTRY-51)', () => {
    const loud = located(place, site(named({ upperCase: true })));
    expect(repeaterName('Ōkai', place, loud).name).toBe('XA-01 ŌKAI');
  });

  it('is at most 23 bytes, not letters (SET-07, SET-51)', () => {
    expect(repeaterName('x'.repeat(17), place, here).problems).toEqual([]);
    expect(repeaterName('x'.repeat(18), place, here).problems).toEqual(['too long']);
    expect(repeaterName('ō'.repeat(8), place, here).problems).toEqual([]);
    expect(repeaterName('ō'.repeat(9), place, here).problems).toEqual(['too long']);
  });

  it.each(['[', ']', '\\', ':', ',', '?', '*'])('has no %s (SET-52)', (sign) => {
    expect(repeaterName(`a${sign}b`, place, here).problems).toEqual(['character']);
  });

  it.each(['\u0000', '\r', '\n', '\t', '\u0085'])(
    'has no control character, as %j (SET-04)',
    (sign) => {
      expect(repeaterName(`a${sign}b`, place, here).problems).toEqual(['control']);
      expect(repeaterName(`${sign}b`, place, here).problems).toEqual(['control']);
    },
  );

  it('does not start with what the template puts there (SET-53)', () => {
    expect(repeaterName('xa-01 Vai', place, here).problems).toContain('prefix');
  });

  it('takes the first level that has a zone (CTRY-50)', () => {
    const file = named({ template: 'XA-{tapu|vanua} {place}' });
    expect(nameStart(place, located(place, site(file)))).toBe('XA-01');
  });

  it('is of the zone around the place, else the nearest, on a level with one (CTRY-42)', () => {
    const file: CountryFile = {
      ...moana,
      levels: moana.levels.map((level) =>
        level.id === 'round' ? { ...level, one: {}, overlaps: false } : level,
      ),
    };
    const between = { lat: 0.2, lon: 179.807 }; // Nearer to 20, at 179.81, than to 10, at 179.8.
    expect(nameStart(place, located(place, site(file)))).toBe('XA-10');
    expect(nameStart(between, located(between, site(file)))).toBe('XA-20');
  });

  it('counts only the zones in the home area with among (CTRY-42)', () => {
    const data = structuredClone(moanaData);
    const [ten, twenty] = data.zones.round ?? [];
    if (!ten || !twenty) throw new Error('no rounds');
    ten.in = { ...ten.in, vanua: ['02'] };
    twenty.in = { ...twenty.in, vanua: ['01'] };
    const file: CountryFile = {
      ...moana,
      levels: moana.levels.map((level) =>
        level.id === 'round' ? { ...level, one: { among: 'vanua' }, overlaps: false } : level,
      ),
    };
    const country = makeCountry(file, data);
    const location = located(place, { countries: [country], airports: [], defaults });
    const fewer = { ...data.zones, round: [{ ...ten, beside: {} }] };
    const none = makeCountry(
      { ...file, naming: { ...file.naming, template: 'XA-{round} {place}' } },
      { ...data, zones: fewer },
    );
    const there = located(place, { countries: [none], airports: [], defaults });
    expect(nameStart(place, there)).toBe('XA');
    expect(nameStart(place, location)).toBe('XA-20'); // Ten is around it, and is not in Vaitu.
  });

  describe('is suggested from', () => {
    const suggest = (naming: Partial<CountryFile['naming']>, places = listed, at = place): string =>
      suggestPart(at, located(at, site(named(naming))), places, defaults);
    const near = { lat: 0.2, lon: 179.8 };

    it('the nearest place within its limit, of its rank', () => {
      expect(suggest({ place: [{ from: 'places', km: 10 }] })).toBe('Vai');
      expect(suggest({ place: [{ from: 'places', km: 5 }] })).toBe('');
      expect(suggest({ place: [{ from: 'places', km: 300, maxRank: 0 }] })).toBe('Lomo');
    });

    it('places that are not named as the zone, by any name', () => {
      const naming = { place: [{ from: 'places', km: 3, notNamed: 'vanua' }] };
      const also = structuredClone(moanaData);
      for (const zone of also.zones.vanua ?? []) zone.names = ['Vai Iti'];
      const country = makeCountry(named(naming), also);
      const there = located(near, { countries: [country], airports: [], defaults });
      const listed2: ListedPlace[] = [
        ['Vai Iti', 2, 179.8, 0.2],
        ['Third', 3, 179.81, 0.2],
      ];
      expect(suggestPart(near, there, listed2, defaults)).toBe('Third');
      const others: ListedPlace[] = [
        ['Else', 2, 179.8, 0.2, 'Vaitu'],
        ['Other', 3, 179.81, 0.2],
      ];
      expect(suggest(naming, others, near)).toBe('Other');
    });

    it('the next that fits, and the next source where none does', () => {
      const long: ListedPlace[] = [
        ['x'.repeat(30), 1, 179.8, 0.2],
        ['Fits', 1, 179.81, 0.2],
      ];
      expect(suggest({ place: [{ from: 'places', km: 10 }] }, long, near)).toBe('Fits');
      const sources = [{ from: 'places', km: 1 }, { from: 'vanua' }];
      expect(suggest({ place: sources }, long.slice(0, 1), near)).toBe('Vaitu');
    });

    it('a level, unless too many share its name', () => {
      expect(suggest({ place: [{ from: 'vanua', unlessSharedBy: 2 }] })).toBe('Vaitu');
      expect(suggest({ place: [{ from: 'vanua', unlessSharedBy: 1 }] })).toBe('');
    });
  });
});

describe('a running repeater’s name read back (CTRY-56, CTRY-57)', () => {
  const templates = [
    'NO-{postnummer|kommune} {place}',
    'SE{kommun}-{place}',
    'DK_{postnummer|kommune}_{place}',
  ];

  it('takes off what any supported country’s template puts in front', () => {
    expect(partOf('NO-5003 Fløyen', templates)).toBe('Fløyen');
    expect(partOf('SE1280-Malmö C', templates)).toBe('Malmö C');
    expect(partOf('DK_8000_Aarhus', templates)).toBe('Aarhus');
    expect(partOf('no-4601 bryggen', templates)).toBe('bryggen');
  });

  it('takes a name that fits none whole', () => {
    expect(partOf('Ulriken  Toppen', templates)).toBe('Ulriken Toppen');
    expect(partOf('NO-5003', templates)).toBe('NO-5003');
  });

  it('takes no place from a name a build ships with', () => {
    expect(partOf('Heltec Repeater', templates)).toBeNull();
    expect(partOf('repeater', templates)).toBeNull();
    expect(partOf('T-Beam 1W Repeater', templates)).toBeNull();
  });
});
