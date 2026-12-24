// Makes the list of airports of all countries, `countries/airports.json` (ZONE-60). To run, from the
// project's folder, also when a country is added or its box changes: node tools/data/airports.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Airport, IndexEntry } from '../../src/domain/country.ts';
import type { Box, Position } from '../../src/domain/geo.ts';
import type { Download } from './download.ts';
import { lines } from './encode.ts';
import { kmBetween, round } from './points-places.ts';
import { record, type Dataset } from './record.ts';

const COUNTRIES = new URL('../../countries/', import.meta.url);
const FOLDER = new URL('../../.reference/airports/', import.meta.url);
const COMMAND = 'node tools/data/airports.ts';

const CSV: Download = {
  url: 'https://davidmegginson.github.io/ourairports-data/airports.csv',
  path: fileURLToPath(new URL('airports.csv', FOLDER)),
  made: (path) => {
    airportsOf(readFileSync(path, 'utf8'));
    return null;
  },
};
const DATASETS: Dataset[] = [
  {
    what: 'Airports',
    name: 'OurAirports',
    url: 'https://ourairports.com/',
    licence: {
      name: 'Unlicense',
      url: 'https://github.com/davidmegginson/ourairports-data/blob/main/LICENSE',
    },
    files: ['airports.json'],
    downloads: [CSV],
  },
];

/** How far outside the countries' boxes a place may be. */
const MARGIN_KM = 25;
const KM_PER_DEGREE = 111.19;
/** Cells are split until they are this small, from the middle to a corner. */
const CELL_KM = 0.5;

/** With scheduled service and a code, heliports left out (chapter 03, "Made by rule"). */
export function airportsOf(csv: string): Airport[] {
  const [head = [], ...rows] = rowsOf(csv);
  const column = (name: string): number => {
    const at = head.indexOf(name);
    if (at < 0) throw new Error(`the airports have no column ${name}`);
    return at;
  };
  const [type, name, lat, lon, service, code] = [
    column('type'),
    column('name'),
    column('latitude_deg'),
    column('longitude_deg'),
    column('scheduled_service'),
    column('iata_code'),
  ];
  return rows
    .filter((row) => row[service] === 'yes' && row[code] && row[type] !== 'heliport')
    .map((row) => ({
      code: (row[code] ?? '').toLowerCase(),
      name: row[name] ?? '',
      point: [round(Number(row[lon])), round(Number(row[lat]))],
    }));
}

/** Comma-separated values, where a value in quotes may hold commas, quotes and line breaks. */
export function rowsOf(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  for (const [, quoted, plain = '', end] of csv.matchAll(
    /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g,
  )) {
    row.push(quoted?.replaceAll('""', '"') ?? plain);
    if (end === ',') continue;
    if (row.length > 1) rows.push(row);
    row = [];
  }
  return rows;
}

/** Those that are the nearest to some place in a box or within 25 km of it. */
export function nearestSomewhere(airports: Airport[], boxes: Box[]): Airport[] {
  const found = new Set(boxes.flatMap((box) => nearestIn(widened(box), airports)));
  return [...found].sort((a, b) => (a.code < b.code ? -1 : 1));
}

function widened([west, south, east, north]: Box): Box {
  const lat = MARGIN_KM / KM_PER_DEGREE;
  const lon = lat / Math.cos(((north + lat) * Math.PI) / 180);
  return [west - lon, south - lat, east + lon, north + lat];
}

/**
 * No airport is missed: from a cell's middle, one that is the nearest to a place in the cell is at
 * most twice the way to a corner further away than the one nearest to the middle.
 */
function nearestIn(box: Box, airports: Airport[]): Airport[] {
  const [west, south, east, north] = box;
  const middle: Position = [(west + east) / 2, (south + north) / 2];
  const km = airports.map(({ point }) => kmBetween(middle, point));
  const corner = Math.max(kmBetween(middle, [west, south]), kmBetween(middle, [west, north]));
  const limit = Math.min(...km) + 2 * corner;
  const left = airports.filter((_, i) => (km[i] ?? Infinity) <= limit);
  if (left.length <= 1 || corner < CELL_KM) return left;
  const [lon, lat] = middle;
  const quarters: Box[] = [
    [west, south, lon, lat],
    [lon, south, east, lat],
    [west, lat, lon, north],
    [lon, lat, east, north],
  ];
  return [...new Set(quarters.flatMap((quarter) => nearestIn(quarter, left)))];
}

/** What was listed before stays: as it is if it is still open, else as retired (ZONE-60). */
export function withRetired(airports: Airport[], before: Airport[], open: Airport[]): Airport[] {
  const listed = new Set(airports.map(({ code }) => code));
  const kept = before
    .filter(({ code }) => !listed.has(code))
    .map(
      (airport) => open.find(({ code }) => code === airport.code) ?? { ...airport, retired: true },
    );
  return [...airports, ...kept].sort((a, b) => (a.code < b.code ? -1 : 1));
}

/** The codes are region names. */
export function checkCodes(airports: Airport[]): void {
  const codes = airports.map(({ code }) => code);
  const wrong = codes.find((code, i) => !/^[a-z]{3}$/.test(code) || codes.indexOf(code) !== i);
  if (wrong !== undefined) throw new Error(`not an airport's code, or there twice: ${wrong}`);
}

async function main(): Promise<void> {
  mkdirSync(FOLDER, { recursive: true });
  const read = (name: string): unknown =>
    JSON.parse(readFileSync(new URL(name, COUNTRIES), 'utf8'));
  const write = (name: string, data: object, depth: number): void => {
    writeFileSync(new URL(name, COUNTRIES), `${lines(data, depth)}\n`);
  };
  const recordUrl = new URL('airports.data.json', COUNTRIES);
  const recorded = await record(COMMAND, DATASETS, fileURLToPath(recordUrl));
  const open = airportsOf(readFileSync(CSV.path, 'utf8'));
  const boxes = (read('index.json') as IndexEntry[]).map(({ box }) => box);
  const before = existsSync(new URL('airports.json', COUNTRIES))
    ? (read('airports.json') as Airport[])
    : [];
  const airports = withRetired(nearestSomewhere(open, boxes), before, open);
  checkCodes(airports);
  write('airports.json', airports, 1);
  write('airports.data.json', recorded, 2);
  console.log(`${String(airports.length)} airports`);
}

if (import.meta.main) await main();
