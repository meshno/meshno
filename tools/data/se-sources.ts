// Sweden's sources: OpenStreetMap, through Geofabrik, and Statistics Sweden (SCB), through the API of
// its statistical database. All are free of any account.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Download } from './download.ts';
import type { Named } from './no-sources.ts';
import { dayOfOsm, withFile } from './osm.ts';
import type { Dataset } from './record.ts';

export const FOLDER = new URL('../../.reference/se/', import.meta.url);

/** To take a newer one, give the date of one that Geofabrik has. */
const OSM_FILE = 'sweden-261124.osm.pbf';
const pathOf = (file: string): string => fileURLToPath(new URL(file, FOLDER));

const OSM: Download = {
  url: `https://download.geofabrik.de/europe/sweden/${OSM_FILE}`,
  path: pathOf(OSM_FILE),
  made: (path) => withFile(path, dayOfOsm),
};
export const OSM_PATH = OSM.path;

const table = (id: string, file: string, choice: Record<string, string>): Download => ({
  url: `https://statistikdatabasen.scb.se/api/v2/tables/${id}/data?lang=sv&outputFormat=json-stat2${Object.entries(
    choice,
  )
    .map(([key, value]) => `&valuecodes%5B${key}%5D=${value}`)
    .join('')}`,
  path: pathOf(file),
  made: (path) => readTable(path).updated.slice(0, 10),
});
/** For the codes and names of its regions. */
const REGIONS = table('TAB628', 'regions.json', {
  Region: '*',
  ContentsCode: 'BE0101U2',
  Kon: '1%2B2',
  Tid: 'top(1)',
});
/** Residents of the newest year, in the outlines of 2023, which are the newest. */
const URBAN_AREAS = table('TAB4060', 'urban-areas.json', {
  Region: '*',
  BasarTatort: 'T2023',
  ContentsCode: '000000WA',
  Tid: 'top(1)',
});

const CC0 = { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };

export const DATASETS: Dataset[] = [
  {
    what: 'Kommuner, the territory, the coast, towns, villages and districts',
    name: 'OpenStreetMap, Sweden, by Geofabrik',
    url: 'https://download.geofabrik.de/europe/sweden.html',
    licence: { name: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/' },
    files: ['areas.json', 'places.json', 'zones.stad.json'],
    downloads: [OSM],
  },
  {
    what: 'The names and codes of the kommuner and län',
    name: 'Statistics Sweden (SCB), table TAB628, population by region',
    url: 'https://www.statistikdatabasen.scb.se/',
    licence: CC0,
    files: ['zones.json'],
    downloads: [REGIONS],
  },
  {
    what: 'Urban areas and their residents, for the cities',
    name: 'Statistics Sweden (SCB), table TAB4060, population of urban areas',
    url: 'https://www.statistikdatabasen.scb.se/',
    licence: CC0,
    files: ['zones.json', 'zones.stad.json'],
    downloads: [URBAN_AREAS],
  },
];

/** A table as JSON-stat, with one value for each region. */
export interface Table {
  updated: string;
  dimension: {
    Region: { category: { index: Record<string, number>; label: Record<string, string> } };
  };
  value: (number | null)[];
}

export interface UrbanArea {
  /** The kommun that most of it is in. */
  kommun: string;
  name: string;
  residents: number;
}

export const readRegions = (): Table => readTable(REGIONS.path);
export const readUrbanAreas = (): Table => readTable(URBAN_AREAS.path);

function readTable(path: string): Table {
  const read = JSON.parse(readFileSync(path, 'utf8')) as Table;
  const { index } = read.dimension.Region.category;
  if (Object.keys(index).length !== read.value.length) {
    throw new Error(`${path} does not have one value for each region`);
  }
  return read;
}

const namesIn = ({ dimension }: Table, code: RegExp): Named[] =>
  Object.entries(dimension.Region.category.label)
    .filter(([key]) => code.test(key))
    .map(([key, name]) => ({ code: key, name: name.trim() }))
    .sort((a, b) => (a.code < b.code ? -1 : 1));

export const kommunerOf = (regions: Table): Named[] => namesIn(regions, /^\d{4}$/);

/** `Stockholms län` is called Stockholm; the full name is kept. 00 is the whole country. */
export function lanOf(regions: Table): Named[] {
  return namesIn(regions, /^(?!00)\d\d$/).map(({ code, name }) => {
    const short = /^(.+?)s? län$/.exec(name)?.[1];
    if (!short) throw new Error(`not the name of a län: ${name}`);
    return { code, name: short, full: name };
  });
}

/** Without those that are no urban area any more, which have no residents. */
export function urbanAreasOf({ dimension, value }: Table): UrbanArea[] {
  const { index, label } = dimension.Region.category;
  return Object.entries(index).flatMap(([code, at]) => {
    const residents = value[at];
    const kommun = /^(\d{4})T/.exec(code)?.[1];
    return kommun && typeof residents === 'number'
      ? [{ kommun, name: label[code]?.trim() ?? '', residents }]
      : [];
  });
}
