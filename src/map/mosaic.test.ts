import { expect, it } from 'vitest';
import { readFiles, siteOf } from '../../tools/site';
import { holds, kmToPoint, makeArea, type Place, type Position } from '../domain/geo';
import { regionsAt } from '../domain/regions';
import { carriedAround, levelsOf, middleOf, mosaicOf, regionsOfLevel, ringsUnder } from './mosaic';
import type { Shapes } from './shapes';

const site = siteOf(readFiles());
const { airports } = site;
const everyLevel = site.countries.flatMap((country) =>
  levelsOf(country).map((level) => ({
    ...{ country, level, name: `${country.file.id} ${level.id}` },
    regions: regionsOfLevel(country, level, site),
  })),
);

it.each(everyLevel)('$name: every region is there, no two neighbours in one colour', (one) => {
  const { features } = mosaicOf(one.regions, one.country, one.level, site);
  expect(one.regions.length).toBeGreaterThan(0);
  const named = features.filter(({ properties }) => properties.kind === 'name');
  expect(named.map(({ properties }) => properties.name).sort()).toEqual(
    one.regions.map(({ name }) => name).sort(),
  );
  const corners = new Map<string, Map<string, number>>();
  for (const { properties, geometry } of features) {
    if (geometry.type !== 'MultiPolygon') continue;
    for (const position of geometry.coordinates.flat(2)) {
      const at = corners.get(String(position)) ?? new Map<string, number>();
      corners.set(String(position), at.set(properties.name, properties.colour));
    }
  }
  for (const at of corners.values()) expect(new Set(at.values()).size).toBe(at.size);
});

it('has a rim where the rules give the region too, and none beyond', () => {
  const polygonsOf = ({ features }: Shapes) =>
    features.flatMap(({ geometry }) =>
      geometry.type === 'MultiPolygon' ? geometry.coordinates : [],
    );
  let within = 0;
  let beyond = 0;
  for (const { country, level, regions } of everyLevel) {
    if (!level.join?.some(({ rule }) => rule === 'near')) continue;
    const region = regions[Math.floor(regions.length / 2)];
    if (!region) continue;
    const rim = makeArea(polygonsOf(carriedAround(region, country, site)));
    const [west, south, east, north] = rim.box;
    for (let i = 0; i < 400; i++) {
      const place: Place = {
        lon: west + ((east - west) * (i % 20)) / 19,
        lat: south + ((north - south) * Math.floor(i / 20)) / 19,
      };
      const given = regionsAt(place, site);
      if (!given) continue;
      const isGiven = given.some(({ name }) => name === region.name);
      if (isGiven === holds(rim, place)) {
        if (isGiven) within++;
        else beyond++;
        continue;
      }
      // Drawn on a grid, it is a little off at its edge.
      const step = kmToPoint({ lat: south, lon: west }, [east, north]) / 45;
      const near = [0, 1, 2, 3, 4, 5, 6, 7].some((k) => {
        const [x, y] = [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)];
        const lat = place.lat + (y * step) / 111;
        const lon = place.lon + (x * step) / 111 / Math.cos((lat * Math.PI) / 180);
        return holds(rim, { lat, lon }) !== holds(rim, place);
      });
      expect(near, `${region.name} at ${JSON.stringify(place)}`).toBe(true);
    }
  }
  expect(within).toBeGreaterThan(300);
  expect(beyond).toBeGreaterThan(100);
});

it('has a line where two airports are as near, and no other nearer', () => {
  for (const { country, level, regions } of everyLevel) {
    const { features } = mosaicOf(regions, country, level, site);
    const cells = features.find(({ properties }) => properties.kind === 'cell');
    if (cells?.geometry.type !== 'MultiLineString') continue;
    expect(cells.geometry.coordinates.length).toBeGreaterThan(5);
    const open = airports.filter(({ retired }) => !retired);
    const listed = new Set(regions.map(({ zone }) => zone));
    for (const [lon, lat] of cells.geometry.coordinates.flat().filter((_, i) => i % 10 === 0)) {
      const [first, second] = open
        .map((airport) => ({ airport, km: kmToPoint({ lat, lon }, airport.point) }))
        .sort((a, b) => a.km - b.km);
      if (!first || !second) throw new Error('no airports');
      expect(second.km - first.km).toBeLessThan(0.01);
      expect(listed.has(first.airport) && listed.has(second.airport)).toBe(true);
    }
  }
});

it('leaves out a hole, and keeps what lies apart', () => {
  const grid = (rows: string[]): number[][] =>
    rows.map((row) => Array.from(row, (one) => (one === '#' ? 0 : 2)));
  const rings = ringsUnder(grid(['.......', '.###.#.', '.#.#...', '.###...', '.......']));
  expect(rings).toHaveLength(2);
  const isIn = (at: Position): boolean =>
    holds(makeArea(rings.map((ring) => [ring])), { lon: at[0], lat: at[1] });
  expect([isIn([1, 1]), isIn([5, 1]), isIn([4.9, 3])]).toEqual([true, true, false]);
});

it.each(everyLevel)('$name: a repeater in the middle of a region gets it (UI-101)', (one) => {
  const own = { ...site, countries: [one.country] };
  const lacking = one.regions.filter((region) => {
    const [lon, lat] = region.zone?.point ?? [NaN, NaN];
    // One abroad has none.
    const isAbroad = region.zone?.point && !holds(one.country.territory, { lat, lon });
    return !isAbroad && middleOf(region, own) === null;
  });
  // Of a postcode on an islet, for one, the middle may be sea.
  expect(lacking.length).toBeLessThanOrEqual(1);
});

it('has no two regions of one name in a country, as a link has only that (UI-101)', () => {
  for (const { file } of site.countries) {
    const names = everyLevel
      .filter(({ country }) => country.file.id === file.id)
      .flatMap(({ regions }) => regions.map(({ name }) => name));
    expect(new Set(names).size, file.id).toBe(names.length);
  }
});
