import { readdirSync, readFileSync } from 'node:fs';
import { joinData, type AreasFile } from '../src/domain/areas';
import {
  makeCountry,
  type Airport,
  type CountryData,
  type CountryFile,
  type IndexEntry,
  type ListedPlace,
  type ZoneData,
} from '../src/domain/country';
import type { Place } from '../src/domain/geo';
import { repeaterName, suggestPart } from '../src/domain/names';
import { locate, regionsAt, type Site } from '../src/domain/regions';
import type { MadeNodes } from '../src/sim/nodes';
import type { CountryFiles, Files } from './check';

const ROOT = new URL('../countries/', import.meta.url);

/** Every country that has a folder, so that one which the index does not list is found. */
export function readFiles(): Files {
  // A hidden folder is a tool's, not a country.
  const ids = readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map(({ name }) => name);
  return {
    index: read('index.json'),
    defaults: read('defaults.json'),
    airports: read('airports.json'),
    airportRecords: [read('airports.data.json')],
    countries: Object.fromEntries(ids.map((id) => [id, readCountry(id)])),
  };
}

/** Files that `checkSite` finds nothing wrong with. */
export function siteOf({ index, defaults, airports, countries }: Files): Site {
  return {
    countries: (index as IndexEntry[]).flatMap(({ id }) => {
      const files = countries[id];
      return files ? [makeCountry(files.file as CountryFile, files.data as CountryData)] : [];
    }),
    airports: airports as Airport[],
    defaults: defaults as Site['defaults'],
  };
}

/** The simulated mesh's nodes as they are kept, each with the regions the site gives there now, and a
 *  repeater with the name (CTRY-50 to CTRY-53). */
export function nodesText({ nodes, losses }: MadeNodes, site: Site): string {
  const placesOf = new Map(
    site.countries.map(({ file: { id } }) => [id, read(`${id}/places.json`) as ListedPlace[]]),
  );
  const nameAt = (place: Place): string | null => {
    const location = locate(place, site);
    if (!location) return null;
    const places = placesOf.get(location.country.file.id) ?? [];
    return repeaterName(suggestPart(place, location, places, site.defaults), place, location).name;
  };
  const now = nodes.map((node) => {
    const [lon, lat] = node.at;
    const place = { lat, lon };
    const regions = regionsAt(place, site);
    const name = node.kind === 'companion' ? node.name : nameAt(place);
    if (!regions || !name) throw new Error(`${node.name} is in no country`);
    // Its own country's: near a border the site gives the other country as well.
    const inside = regions.filter(
      ({ country, level, why }) =>
        country === node.country &&
        (level === 'country' || (level !== 'always' && why.kind === 'inside')),
    );
    return {
      ...node,
      name,
      regions: regions.map((region) => region.name),
      ...(node.kind === 'companion' && { scopes: inside.map((region) => region.name) }),
    };
  });
  const lines = (list: unknown[]): string => list.map((one) => JSON.stringify(one)).join(',\n');
  return `{"nodes":[\n${lines(now)}\n],"losses":[\n${lines(losses)}\n]}\n`;
}

function readCountry(id: string): CountryFiles {
  const names = readdirSync(new URL(`${id}/`, ROOT)).filter((name) => name.endsWith('.json'));
  const all = (pattern: RegExp): unknown[] =>
    names.filter((name) => pattern.test(name)).map((name) => read(`${id}/${name}`));
  return {
    file: read(`${id}.json`),
    data: joinData(all(/^zones\b/) as Record<string, ZoneData[]>[], all(/^areas\b/) as AreasFile[]),
    places: read(`${id}/places.json`),
    records: all(/\bdata\.json$/),
    names,
  };
}

function read(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));
}
