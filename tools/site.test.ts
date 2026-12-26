import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { AreasFile } from '../src/domain/areas';
import type { Country, Zone } from '../src/domain/country';
import { holds, makeArea, type Place } from '../src/domain/geo';
import { knownRegions, locate, regionsAt } from '../src/domain/regions';
import { isValid, resolveSettings, type Settings } from '../src/domain/settings';
import { makeChannelNames } from './channels';
import { checkSite } from './check';
import type { MadeNodes } from '../src/sim/nodes';
import { linksOf, routeOf, send } from '../src/sim/run';
import { pathTo, stage } from '../src/sim/staged';
import { nodesText, readFiles, siteOf } from './site';

// The places are many, and a machine may be busy.
const SLOW = { timeout: 30_000 };

const files = readFiles();
const site = siteOf(files);

it('finds nothing wrong with the real countries', () => {
  expect(site.countries).not.toEqual([]);
  expect(checkSite(files)).toEqual([]);
});

// `npx vitest run -u` accepts a difference.
it('gives the recorded region names (CTRY-16)', async () => {
  const lines = [...knownRegions(site).values()].map(
    ({ name, country, level, title }) =>
      `${name}\t${level === 'always' || level === 'country' ? country : level}\t${
        typeof title === 'string' ? title : title.en
      }\n`,
  );
  await expect(lines.join('')).toMatchFileSnapshot('../test/regions.txt');
});

// `npx vitest run -u` accepts a difference. The site reads the names from the record.
it('gives the recorded channel names, keeping those recorded (CTRY-16, CHAN-21, CHAN-28)', async () => {
  const path = new URL('../countries/channels.json', import.meta.url);
  const recorded = existsSync(path)
    ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>)
    : {};
  const { names } = makeChannelNames(site, recorded);
  await expect(`${JSON.stringify(names, null, 1)}\n`).toMatchFileSnapshot(
    '../countries/channels.json',
  );
});

// `npx vitest run -u` accepts a difference. The nodes are made by `tools/nodes.ts`.
it(
  'gives the simulated nodes the regions of where they stand',
  async () => {
    const path = new URL('../countries/nodes.json', import.meta.url);
    const made = JSON.parse(readFileSync(path, 'utf8')) as MadeNodes;
    await expect(nodesText(made, site)).toMatchFileSnapshot('../countries/nodes.json');
    const countryOf = new Map(
      [...knownRegions(site).values()].map((one) => [one.name, one.country]),
    );
    for (const { at, country, scopes = [] } of made.nodes) {
      expect(locate({ lon: at[0], lat: at[1] }, site)?.country.file.id).toBe(country);
      // A companion near a border does not send to the other side's.
      expect(scopes.filter((name) => countryOf.get(name) !== country)).toEqual([]);
    }
  },
  SLOW.timeout,
);

it('has demos that show what they are to (UI-90)', () => {
  const path = new URL('../countries/nodes.json', import.meta.url);
  const made = JSON.parse(readFileSync(path, 'utf8')) as MadeNodes;
  const settings = new Map(
    site.countries.map(({ file }) => [file.id, resolveSettings(file, site.defaults)]),
  );
  const settingsOf = (id: string) => settings.get(id) ?? expect.fail(`no ${id}`);
  const told = site.countries.filter(({ file }) => file.examples.story);
  expect(told).not.toEqual([]);
  for (const { file } of told) {
    const { place, regions: reaches = [] } = file.examples.story ?? {};
    const companion = made.nodes.findIndex(
      ({ kind, country }) => kind === 'companion' && country === file.id,
    );
    const countOf = (region: string | null, hasRegions = region !== null) =>
      routeOf(send(made, settingsOf, [{ from: companion, region }], hasRegions)).length;
    // Each wider region further than the one before, and without a region further than all.
    for (const name of reaches) expect(made.nodes[companion]?.scopes, place).toContain(name);
    const counts = [...reaches, null].map((to) => countOf(to));
    expect(counts, place).toEqual(counts.toSorted((a, b) => a - b));
    expect(counts[0], place).toBeGreaterThan(3);
    expect(counts[0], place).toBeLessThan(30);
    expect(countOf(null), place).toBeGreaterThan(200);
    // The hop limit stops a good part of it.
    expect(countOf(null, true), place).toBeLessThan(countOf(null) * 0.7);
    // The staged one goes a good way in regions, and is met by another without them.
    const links = linksOf(made, settingsOf);
    const friend = file.examples.story?.friend.coordinates ?? [0, 0];
    const path = pathTo(made.nodes, links, companion, friend);
    expect(path.length, place).toBeGreaterThan(5);
    expect(path.length, place).toBeLessThan(15);
    const [scoped, unscoped] = [true, false].map((has) => stage(made.nodes, links, path, has));
    expect(scoped?.hops, place).toHaveLength(path.length - 1);
    expect(unscoped?.hops.length, place).toBeLessThan(path.length - 1);
    expect(unscoped?.intruder, place).not.toBeNull();
    // Others are heard both ways, and far more without.
    const sent = [scoped, unscoped].map(
      (one) =>
        one?.others.filter(({ kind, at }) => kind === 'sends' && at < (unscoped?.end ?? 0)).length,
    );
    expect(sent[0], place).toBeGreaterThan(50);
    expect(sent[1], place).toBeGreaterThan((sent[0] ?? 0) * 1.5);
  }
});

// `npx vitest run -u` accepts a difference.
it('gives the recorded settings (CTRY-17)', async () => {
  const { countries, defaults } = site;
  const lines = countries.flatMap(({ file }) =>
    Object.entries(resolveSettings(file, defaults)).map(
      ([name, { value, from }]) => `${file.id}\t${name}\t${JSON.stringify(value)}\t${from}\n`,
    ),
  );
  await expect(lines.join('')).toMatchFileSnapshot('../test/settings.txt');
});

it('has settings that chapter 04 accepts (SET-03)', () => {
  for (const { file } of site.countries) {
    for (const [name, { value }] of Object.entries(resolveSettings(file, site.defaults))) {
      expect([name, isValid(name as keyof Settings, value)]).toEqual([name, true]);
    }
  }
});

describe.each(site.countries.map((country) => ({ id: country.file.id, country })))(
  '$id',
  ({ id, country }) => {
    const folder = new URL(`../countries/${id}/`, import.meta.url);
    const areaFiles = readdirSync(folder).filter((name) => name.startsWith('areas'));

    it('carries at most 24 regions at each of 500 places (ZONE-70)', SLOW, () => {
      const places = samplePlaces(country, 500);
      const most = Math.max(...places.map((place) => regionsAt(place, site)?.length ?? Infinity));
      expect(places).toHaveLength(500);
      expect(most).toBeLessThanOrEqual(24);
    });

    it.each(areaFiles)('%s gives each border to one area on each side (CTRY-73)', (name) => {
      const file = JSON.parse(readFileSync(new URL(name, folder), 'utf8')) as AreasFile;
      for (const codes of Object.values(file.areas)) {
        const used = Object.values(codes).flat(3);
        expect(new Set(used).size).toBe(used.length);
      }
    });

    it('has no area of a level over another of it (CTRY-73)', SLOW, () => {
      const levels = country.file.levels.filter(({ overlaps }) => !overlaps);
      for (const { id: level } of levels) {
        const zones = country.zones.get(level) ?? [];
        expect(zones.filter((zone) => overlapsOne(zone, zones)).map(({ code }) => code)).toEqual(
          [],
        );
      }
    });

    it('is within its budget of 250 kB, without levels that only name places', () => {
      const { levels } = country.file as { levels: { id: string; one?: object }[] };
      const forNames = levels.filter(({ one }) => one).map(({ id }) => id);
      const bytes = readdirSync(folder)
        .filter((name) => /^(areas|zones)\b/.test(name))
        .filter((name) => !forNames.some((id) => name.includes(`.${id}.`)))
        .map((name) => gzipSync(readFileSync(new URL(name, folder)), { level: 9 }).length);
      expect(bytes.reduce((sum, size) => sum + size)).toBeLessThanOrEqual(250_000);
    });
  },
);

/** Where areas share a border they have the same corners, so one of another's is in none. */
function overlapsOne(zone: Zone, zones: Zone[]): boolean {
  const corners = zone.area?.polygons.flat(2) ?? [];
  return zones.some(({ area }) => {
    if (!area || area === zone.area) return false;
    const [west, south, east, north] = area.box;
    const here = corners.filter(
      ([lon, lat]) => lon > west && lon < east && lat > south && lat < north,
    );
    if (here.length === 0) return false;
    const shared = new Set(area.polygons.flat(2).map(String));
    return here.some(([lon, lat]) => !shared.has(String([lon, lat])) && holds(area, { lat, lon }));
  });
}

/** Half anywhere, half within 1 km or so of a border or coast; the same every time. */
function samplePlaces(country: Country, count: number): Place[] {
  const { zones, territory, file } = country;
  let state = 1;
  const random = (): number => (state = (state * 48271) % 2147483647) / 2147483647;
  const corners = (zones.get(file.place.level) ?? []).flatMap(
    (zone) => zone.area?.polygons.flat(2) ?? [],
  );
  const [west, south, east, north] = makeArea(territory.polygons).box;
  const places: Place[] = [];
  while (places.length < count) {
    const corner = corners[Math.floor(random() * corners.length)] ?? [0, 0];
    const place =
      places.length % 2 === 0
        ? { lon: west + random() * (east - west), lat: south + random() * (north - south) }
        : { lon: corner[0] + (random() - 0.5) / 50, lat: corner[1] + (random() - 0.5) / 50 };
    if (locate(place, site)?.country === country) places.push(place);
  }
  return places;
}
