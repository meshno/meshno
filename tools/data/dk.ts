// Makes Denmark's data in `countries/dk` (chapter 03). To run, from the project's folder:
// node --max-old-space-size=12000 tools/data/dk.ts
// The downloads, about 500 MB, go to `.reference/dk` and stay there. Delete one and its entry in
// `data.json` to take a new edition of it. The same downloads give the same files.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { areasOf, buildAreas, checkAccuracy, edgesBetween, LIMITS, SEA } from './build.ts';
import { encodeDrawn, postcodeZones } from './dk-meshguide.ts';
import { nearestEdges, readAddresses } from './dk-postcodes.ts';
import { DATASETS, FOLDER, OSM_PATH, readOmrader, readPostomrader } from './dk-sources.ts';
import { lines } from './encode.ts';
import type { Named } from './no-sources.ts';
import { disagreeing, landAndWater, readShapes, WATER, type OsmArea } from './osm-areas.ts';
import { readPlaces } from './osm-places.ts';
import { withFile, type Tags } from './osm.ts';
import { Locator, overlay, type Laid } from './overlay.ts';
import { distance, edgesOf, round, type Edge, type Point } from './planar.ts';
import { rowOf, shownOnce } from './points-places.ts';
import { record } from './record.ts';

const OUT = new URL('../../countries/dk/', import.meta.url);
const COMMAND = 'node --max-old-space-size=12000 tools/data/dk.ts';

/** German names of places have no official standing, and some are wrong in the source. */
const LANGUAGES = ['da'];

/** As `limitMax` of `postnr2` in `dk.json`: how far a user can ask for. */
export const BESIDE_KM = 25;

/** In metres. The postcodes in the cities are no larger than a street. */
const POSTCODE_BORDER = 10;

/** Where a border comes to cross itself when it is rounded. The loop, of 1 m, is left out. */
const LOOPS: Point[] = [round(9.23473, 55.45799)];
const LOOP_M = 2;

const KOMMUNER = 98;

const isDenmark = (tags: Tags): boolean =>
  tags.get('admin_level') === '2' && tags.get('ISO3166-1') === 'DK';
const isRegion = (tags: Tags): boolean =>
  tags.get('admin_level') === '4' && /^DK-/.test(tags.get('ISO3166-2') ?? '');
/** Sweden's have numbers of four digits, and Germany's have none. */
const isKommune = (tags: Tags): boolean =>
  tags.get('admin_level') === '7' && /^\d{3}$/.test(tags.get('ref') ?? '');
const isWanted = (tags: Tags): boolean =>
  tags.get('boundary') === 'administrative' &&
  (isDenmark(tags) || isRegion(tags) || isKommune(tags));

const GENITIVES = ['Bornholms', 'Københavns', 'Nordfyns', 'Vesthimmerlands'];

/** `Københavns Kommune` is called København; the full name is kept. */
export function kommuneOf(tags: Tags): Named {
  const name = tags.get('name') ?? '';
  const first = /^(.+) (?:K|Regionsk)ommune$/.exec(name)?.[1];
  if (!first) throw new Error(`not the name of a kommune: ${name}`);
  const short = GENITIVES.includes(first) ? first.slice(0, -1) : first;
  return { code: codeOf(tags), name: short, full: name };
}

const regionOf = (tags: Tags): Named => ({ code: codeOf(tags), name: tags.get('name') ?? '' });
const codeOf = (tags: Tags): string => tags.get('ref') ?? '';

const onlyThose = (areas: OsmArea[], isOne: (tags: Tags) => boolean): OsmArea[] =>
  areas
    .filter(({ tags }) => isOne(tags))
    .sort((a, b) => (codeOf(a.tags) < codeOf(b.tags) ? -1 : 1));

const edgesByCode = (areas: OsmArea[]): Edge[] =>
  edgesOf(areas.map(({ tags, shape }) => [codeOf(tags), shape]));

export function territoryOf(areas: OsmArea[]): Edge[] {
  const [denmark, ...others] = onlyThose(areas, isDenmark);
  if (!denmark || others.length > 0) throw new Error('not one Denmark');
  return edgesOf([['dk', denmark.shape]]);
}

/** The kommuner, the regioner, the territory and the coast, laid over each other in it. */
export function layDenmark(areas: OsmArea[], coast: Edge[], loops: Point[]): Laid[] {
  const kommuner = edgesByCode(onlyThose(areas, isKommune));
  const regioner = edgesByCode(onlyThose(areas, isRegion));
  return layCountry([kommuner, regioner, territoryOf(areas)], coast, loops);
}

/** A country's kommuner, their groups and its territory, with the coast, laid over each other. */
export function layCountry(sets: [Edge[], Edge[], Edge[]], coast: Edge[], loops: Point[]): Laid[] {
  const isLoop = ({ a, b }: Laid): boolean =>
    loops.some((loop) => [a, b].every((end) => distance(end, loop, loop) < LOOP_M));
  const laid = overlay([...sets, coast], []).filter((piece) => !isLoop(piece));
  const outside = laid.find(({ left, right }) =>
    [left, right].some(([kommune, , territory]) => kommune !== '' && territory === ''),
  );
  if (outside) throw new Error(`a kommune is outside the territory at ${outside.a.join()}`);
  return landAndWater(laid, sets.length, ([, , territory]) => territory !== '');
}

/**
 * Kommuner with their land only. The rest of the territory is one face: the sea, and what land has no
 * kommune.
 */
const faceOf = ([kommune = '', , territory, coast]: string[]): string =>
  territory === '' ? '' : kommune !== '' && coast !== WATER ? kommune : SEA;

export function kommuneEdges(laid: Laid[]): Edge[] {
  const edges = edgesBetween(laid, faceOf);
  const [wrong] = disagreeing(edges);
  if (wrong) throw new Error(`the kommuner overlap at ${wrong.a.join()}`);
  return edges;
}

/** The region that each kommune is in. */
export function regionByKommune(laid: Laid[]): Map<string, string> {
  const both = edgesBetween(
    laid,
    ([kommune = '', region = '']) => kommune && `${kommune} ${region}`,
  );
  const found = new Map<string, string>();
  for (const face of areasOf(both).keys()) {
    const [kommune = '', region = ''] = face.split(' ');
    if (kommune === '') continue;
    if (region === '' || found.has(kommune)) throw new Error(`${kommune} is not in one region`);
    found.set(kommune, region);
  }
  return found;
}

function write(name: string, data: object, depth = 2): void {
  writeFileSync(new URL(name, OUT), `${lines(data, depth)}\n`);
}

async function main(): Promise<void> {
  mkdirSync(FOLDER, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const recorded = await record(COMMAND, DATASETS, fileURLToPath(new URL('data.json', OUT)));

  const { areas, coast } = withFile(OSM_PATH, (source) => readShapes(source, isWanted));
  const laid = layDenmark(areas, coast, LOOPS);
  const edges = kommuneEdges(laid);
  const file = buildAreas(edges, 'kommune', LIMITS, true);
  const kommuner = onlyThose(areas, isKommune).map(({ tags }) => kommuneOf(tags));
  if (new Set(kommuner.map(({ code }) => code)).size !== KOMMUNER) {
    throw new Error(`not ${String(KOMMUNER)} kommuner`);
  }
  checkAccuracy('kommune', edges, file);
  const regions = regionByKommune(laid);

  const territory = new Locator(territoryOf(areas));
  const areaAt = ([x, y]: Point): string => territory.at(x, y);
  const { addresses, names } = withFile(OSM_PATH, (source) =>
    readAddresses(source, (point) => areaAt(point) !== ''),
  );
  const postcodes = nearestEdges(addresses);
  const [overlap] = disagreeing(postcodes);
  if (overlap) throw new Error(`the postcodes overlap at ${overlap.a.join()}`);
  const found = withFile(OSM_PATH, (source) => readPlaces(source, LANGUAGES, areaAt));
  const places = shownOnce(found);
  console.log(
    `${String(names.size)} postcodes from ${String(addresses.length)} addresses, ${String(places.length)} places of ${String(found.length)}`,
  );

  const [omrader, postomrader] = [readOmrader(), readPostomrader()];
  write('areas.json', file);
  write('zones.json', {
    regioner: onlyThose(areas, isRegion).map(({ tags }) => regionOf(tags)),
    kommune: kommuner.map((kommune): object => {
      const region = regions.get(kommune.code);
      if (region === undefined) throw new Error(`${kommune.name} has no ground`);
      return { ...kommune, in: { regioner: [region] } };
    }),
  });
  write(
    'areas.postnummer.json',
    buildAreas(postcodes, 'postnummer', { ...LIMITS, border: POSTCODE_BORDER }, false),
  );
  write('zones.postnummer.json', {
    postnummer: [...names].map(([code, name]) => ({ code, name })),
  });
  write('areas.omrade.json', encodeDrawn('omrade', omrader));
  write('zones.omrade.json', { omrade: omrader.map(({ code, name }) => ({ code, name })) });
  write('areas.postomrade.json', encodeDrawn('postomrade', postomrader));
  write('zones.postomrade.json', postcodeZones(postomrader, BESIDE_KM));
  write('places.json', places.map(rowOf), 1);
  write('data.json', recorded);
}

if (import.meta.main) await main();
