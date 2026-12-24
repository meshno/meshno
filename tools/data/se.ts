// Makes Sweden's data in `countries/se` (chapter 03). To run, from the project's folder:
// node --max-old-space-size=12000 tools/data/se.ts
// The downloads, about 1 GB, go to `.reference/se` and stay there. Delete one and its entry in
// `data.json` to take a new edition of it. The same downloads give the same files.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildAreas, checkAccuracy, edgesBetween, LIMITS, SEA } from './build.ts';
import { lines } from './encode.ts';
import type { Named } from './no-sources.ts';
import { disagreeing, landAndWater, readShapes, WATER, type OsmArea } from './osm-areas.ts';
import { withFile, type Tags } from './osm.ts';
import { readPlaces } from './osm-places.ts';
import { Locator, overlay, type Laid } from './overlay.ts';
import { distance, edgesOf, round, type Edge, type Point } from './planar.ts';
import { rowOf, shownOnce } from './points-places.ts';
import { record } from './record.ts';
import { citiesOf, type City } from './se-cities.ts';
import {
  DATASETS,
  FOLDER,
  kommunerOf,
  lanOf,
  OSM_PATH,
  readRegions,
  readUrbanAreas,
  urbanAreasOf,
} from './se-sources.ts';

const OUT = new URL('../../countries/se/', import.meta.url);
const COMMAND = 'node --max-old-space-size=12000 tools/data/se.ts';

/** Swedish, and the minority languages that Sweden has places named in: Sami, Finnish, Meänkieli. */
const LANGUAGES = ['sv', 'se', 'smj', 'sma', 'sju', 'sje', 'fi', 'fit'];

/**
 * Where the source's coast is wrong, and is taken as the land's that it is drawn on: islets in water
 * that has no coast of its own, islets on islets, and islets that meet.
 */
const COAST_FAULTS: Point[] = [
  round(18.22495, 62.84665),
  round(18.21573, 62.83833),
  round(24.14977, 65.82795),
  round(17.37996, 58.73102),
  round(19.33647, 59.73042),
  round(18.72468, 59.14544),
  round(19.00648, 59.37189),
  round(19.21269, 59.45216),
  round(19.19081, 59.41864),
];
const FAULT_M = 500;

const isSweden = (tags: Tags): boolean =>
  tags.get('admin_level') === '2' && tags.get('ISO3166-1') === 'SE';
const isKommun = (tags: Tags): boolean => tags.get('admin_level') === '7' && tags.has('ref:scb');
const isWanted = (tags: Tags): boolean =>
  tags.get('boundary') === 'administrative' && (isSweden(tags) || isKommun(tags));

export function kommunEdges(areas: OsmArea[], kommuner: Named[]): Edge[] {
  const found = areas.filter(({ tags }) => isKommun(tags));
  const byCode = new Map(found.map((area) => [area.tags.get('ref:scb') ?? '', area]));
  if (found.length !== kommuner.length) throw new Error(`${String(found.length)} kommuner`);
  return edgesOf(
    kommuner.map(({ code, name }) => {
      const area = byCode.get(code);
      const its = area?.tags.get('short_name');
      if (!area || its !== name)
        throw new Error(`${code} is ${name}, and is ${String(its)} in OSM`);
      return [code, area.shape];
    }),
  );
}

/** The kommuner have to fill the territory, without a gap or an overlap. */
export function checkFilled(kommuner: Edge[], areas: OsmArea[]): void {
  const [sweden, ...others] = areas.filter(({ tags }) => isSweden(tags));
  if (!sweden || others.length > 0) throw new Error('not one Sweden');
  const laid = overlay([kommuner, edgesOf([['se', sweden.shape]])], []);
  const stray = laid.find(({ left, right }) =>
    [left, right].some(([kommun, territory]) => (kommun === '') !== (territory === '')),
  );
  const [overlap] = disagreeing(edgesBetween(laid, ([kommun = '']) => kommun));
  const at = stray ?? overlap;
  if (at) throw new Error(`the kommuner do not fill the territory at ${at.a.join()}`);
}

/** Kommuner with their land only. The sea out to the territorial border is one face. */
const faceOf = ([kommun = '', coast]: string[]): string =>
  kommun && coast === WATER ? SEA : kommun;

export function cutAtCoast(kommuner: Edge[], coast: Edge[], faults: Point[]): Edge[] {
  const laid = overlay([kommuner, coast], []);
  const isCoast = ({ left, right }: Laid): boolean => left[1] !== right[1];
  const before = laid.filter(isCoast);
  const inside = new Set(landAndWater(laid, 1, ([kommun]) => kommun !== ''));
  const metres = ({ a }: Laid): number =>
    Math.min(...faults.map((fault) => distance(a, fault, fault)));
  const faulty = before.filter((piece) => inside.has(piece) && !isCoast(piece));
  const unknown = faulty.find((piece) => metres(piece) > FAULT_M);
  if (unknown) throw new Error(`the coast is wrong at ${unknown.a.join()}`);
  const edges = edgesBetween([...inside], faceOf);
  const [wrong] = disagreeing(edges);
  if (wrong) throw new Error(`the areas overlap at ${wrong.a.join()}`);
  return edges;
}

function inOf(kommun: string, cities: City[]): Record<string, string[]> {
  const stad = cities.filter(({ members }) => members.includes(kommun)).map(({ code }) => code);
  return { lan: [kommun.slice(0, 2)], ...(stad.length > 0 && { stad }) };
}

function write(name: string, data: object, depth: number): void {
  writeFileSync(new URL(name, OUT), `${lines(data, depth)}\n`);
}

async function main(): Promise<void> {
  mkdirSync(FOLDER, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const recorded = await record(COMMAND, DATASETS, fileURLToPath(new URL('data.json', OUT)));
  const regions = readRegions();
  const [lan, kommuner] = [lanOf(regions), kommunerOf(regions)];

  const { areas, coast } = withFile(OSM_PATH, (source) => readShapes(source, isWanted));
  const borders = kommunEdges(areas, kommuner);
  checkFilled(borders, areas);
  const edges = cutAtCoast(borders, coast, COAST_FAULTS);
  const file = buildAreas(edges, 'kommun', LIMITS, true);
  checkAccuracy('kommun', edges, file);

  const locator = new Locator(borders);
  const found = withFile(OSM_PATH, (source) =>
    readPlaces(source, LANGUAGES, ([x, y]) => locator.at(x, y)),
  );
  const places = shownOnce(found);
  const cities = citiesOf(urbanAreasOf(readUrbanAreas()), places, lan, kommuner);
  console.log(
    `${String(places.length)} places of ${String(found.length)}, ${String(cities.length)} cities`,
  );

  write('areas.json', file, 2);
  write(
    'zones.json',
    {
      lan,
      kommun: kommuner.map(({ code, name }) => ({ code, name, in: inOf(code, cities) })),
    },
    2,
  );
  write(
    'zones.stad.json',
    { stad: cities.map(({ code, name, point }) => ({ code, name, point })) },
    2,
  );
  write('places.json', places.map(rowOf), 1);
  write('data.json', recorded, 2);
}

if (import.meta.main) await main();
