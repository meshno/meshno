// Makes Finland's data in `countries/fi` (chapter 03). To run, from the project's folder:
// node --max-old-space-size=12000 tools/data/fi.ts
// The downloads, about 800 MB, go to `.reference/fi` and stay there. Delete one and its entry in
// `data.json` to take a new edition of it. The same downloads give the same files.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { areasOf, buildAreas, checkAccuracy, edgesBetween, LIMITS } from './build.ts';
import { kommuneEdges, layCountry } from './dk.ts';
import { lines } from './encode.ts';
import { DATASETS, FOLDER, OSM_PATH, readPostcodes } from './fi-sources.ts';
import type { Source } from './no-sources.ts';
import { disagreeing, readShapes, type OsmArea } from './osm-areas.ts';
import { namesOf, readPlaces } from './osm-places.ts';
import { withFile, type Tags } from './osm.ts';
import { Locator, overlay, type Laid } from './overlay.ts';
import { edgesOf, keyOf, round, type Edge, type Point, type Shape } from './planar.ts';
import { rowOf, shownOnce } from './points-places.ts';
import { record } from './record.ts';

const OUT = new URL('../../countries/fi/', import.meta.url);
const COMMAND = 'node --max-old-space-size=12000 tools/data/fi.ts';

/** Finnish and Swedish, and the Sami languages of the north. */
const LANGUAGES = ['fi', 'sv', 'se', 'smn', 'sms'];

const [KUNNAT, MAAKUNNAT] = [308, 19];

/** Ground of one kunta inside another that the source does not leave out of that: Pyhäjoki's in Raahe. */
const HOLES: Hole[] = [{ corner: round(24.72717, 64.47002), of: '625', inside: '678' }];

/** Corners of postcodes where rounding makes a border cross itself, and where they go: 1 m away. */
const MOVED: [from: Point, to: Point][] = [
  [round(23.76416, 67.42902), round(23.76416, 67.42901)],
  [round(23.76458, 67.42821), round(23.76459, 67.42821)],
  [round(23.76364, 67.42979), round(23.76364, 67.42978)],
  [round(22.71318, 68.39714), round(22.71318, 68.39713)],
];

interface Hole {
  /** One of its corners. */
  corner: Point;
  of: string;
  inside: string;
}

interface Named {
  code: string;
  name: string;
  names?: string[];
}

/** Russia's have no such number. */
const kuntaCode = (tags: Tags): string | undefined =>
  tags.get('admin_level') === '8' ? /^\d{3}$/.exec(tags.get('ref') ?? '')?.[0] : undefined;
/** By ISO 3166-2, as on air: `fi-18` is Uusimaa. Åland is there on another level too. */
const maakuntaCode = (tags: Tags): string | undefined =>
  tags.get('admin_level') === '4'
    ? /^FI-(\d\d)$/.exec(tags.get('ISO3166-2') ?? '')?.[1]
    : undefined;
const territoryCode = (tags: Tags): string | undefined =>
  tags.get('admin_level') === '2' && tags.get('ISO3166-1') === 'FI' ? 'fi' : undefined;
const LEVELS = [kuntaCode, maakuntaCode, territoryCode];

const isWanted = (tags: Tags): boolean =>
  tags.get('boundary') === 'administrative' && LEVELS.some((codeOf) => codeOf(tags) !== undefined);

/** The areas of one level by code, each with the name in the language most speak there first. */
function levelOf(
  areas: OsmArea[],
  codeOf: (tags: Tags) => string | undefined,
  count: number,
  holes: Hole[] = [],
): { zones: Named[]; edges: Edge[] } {
  const found = areas
    .flatMap(({ tags, shape }) => {
      const code = codeOf(tags);
      return code === undefined ? [] : [{ code, tags, shape }];
    })
    .sort((a, b) => (a.code < b.code ? -1 : 1));
  if (found.length !== count || new Set(found.map(({ code }) => code)).size !== count) {
    throw new Error(`${String(found.length)} areas, not ${String(count)}`);
  }
  const zones = found.map(({ code, tags }) => {
    const [name, ...names] = namesOf(tags, LANGUAGES);
    if (name === undefined) throw new Error(`${code} has no name`);
    return { code, name, ...(names.length > 0 && { names }) };
  });
  const cut = holes.map(({ corner, of, inside }): [string, Shape] => {
    const rings = found.filter(({ code }) => code === of).flatMap(({ shape }) => shape.flat());
    const ring = rings.find((points) => points.some((point) => keyOf(point) === keyOf(corner)));
    if (!ring) throw new Error(`${of} has no corner at ${corner.join()}`);
    return [inside, [[[], ring]]];
  });
  return {
    zones,
    edges: edgesOf([...found.map(({ code, shape }): [string, Shape] => [code, shape]), ...cut]),
  };
}

export function layFinland(
  areas: OsmArea[],
  coast: Edge[],
  [kunnat, maakunnat] = [KUNNAT, MAAKUNNAT],
  holes = HOLES,
): { laid: Laid[]; territory: Edge[]; kunta: Named[]; maakunta: Named[] } {
  const kunta = levelOf(areas, kuntaCode, kunnat, holes);
  const maakunta = levelOf(areas, maakuntaCode, maakunnat);
  const territory = levelOf(areas, territoryCode, 1).edges;
  return {
    laid: layCountry([kunta.edges, maakunta.edges, territory], coast, []),
    territory,
    kunta: kunta.zones,
    maakunta: maakunta.zones,
  };
}

/**
 * The kunnat, each in the maakunta that most of it is in: the source draws some of their borders a
 * little apart.
 */
export function kuntaZones(kunta: Named[], laid: Laid[]): object[] {
  const both = edgesBetween(laid, ([code = '', group = '']) => code && group && `${code} ${group}`);
  const largestFirst = [...areasOf(both)].sort(([, a], [, b]) => b - a);
  return kunta.map((zone) => {
    const [most] = largestFirst.filter(([face]) => face.startsWith(`${zone.code} `));
    if (!most) throw new Error(`${zone.name} has no ground`);
    return { ...zone, in: { maakunta: [most[0].slice(zone.code.length + 1)] } };
  });
}

export function postcodeEdges(postcodes: Source[], moved: [from: Point, to: Point][]): Edge[] {
  const places = new Map(moved.map(([from, to]) => [keyOf(from), to]));
  const shapes = postcodes.map(({ code, shape }): [string, Shape] => [
    code,
    shape.map((rings) =>
      rings.map((ring) => ring.map((point) => places.get(keyOf(point)) ?? point)),
    ),
  ]);
  const laid = overlay([edgesOf(shapes)], []);
  const edges = edgesBetween(laid, ([postcode = '']) => postcode);
  const [wrong] = disagreeing(edges);
  if (wrong) throw new Error(`the postcodes overlap at ${wrong.a.join()}`);
  return edges;
}

function write(name: string, data: object, depth = 2): void {
  writeFileSync(new URL(name, OUT), `${lines(data, depth)}\n`);
}

async function main(): Promise<void> {
  mkdirSync(FOLDER, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const recorded = await record(COMMAND, DATASETS, fileURLToPath(new URL('data.json', OUT)));

  const postcodes = readPostcodes();
  const borders = postcodeEdges(postcodes, MOVED);
  const postcodeAreas = buildAreas(borders, 'postinumero', LIMITS, false);
  checkAccuracy('postinumero', borders, postcodeAreas);

  const { areas, coast } = withFile(OSM_PATH, (source) => readShapes(source, isWanted));
  const { laid, territory, kunta, maakunta } = layFinland(areas, coast);
  const edges = kommuneEdges(laid);
  const file = buildAreas(edges, 'kunta', LIMITS, true);
  checkAccuracy('kunta', edges, file);

  const locator = new Locator(territory);
  const found = withFile(OSM_PATH, (source) =>
    readPlaces(source, LANGUAGES, ([x, y]) => locator.at(x, y)),
  );
  const places = shownOnce(found);
  console.log(`${String(places.length)} places of ${String(found.length)}`);

  write('areas.json', file);
  write('zones.json', { maakunta, kunta: kuntaZones(kunta, laid) });
  write('areas.postinumero.json', postcodeAreas);
  write('zones.postinumero.json', {
    postinumero: postcodes.map(({ code, name }) => ({ code, name })),
  });
  write('places.json', places.map(rowOf), 1);
  write('data.json', recorded);
}

if (import.meta.main) await main();
