// Denmark's sources: OpenStreetMap, through Geofabrik, and what meshguide.dk publishes. All are free
// of any account.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Download } from './download.ts';
import type { Source } from './no-sources.ts';
import { dayOfOsm, withFile } from './osm.ts';
import { round, type Ring } from './planar.ts';
import type { Dataset } from './record.ts';

export const FOLDER = new URL('../../.reference/dk/', import.meta.url);

/** To take a newer one, give the date of one that Geofabrik has. */
const OSM_FILE = 'denmark-261124.osm.pbf';
const pathOf = (file: string): string => fileURLToPath(new URL(file, FOLDER));

const OSM: Download = {
  url: `https://download.geofabrik.de/europe/denmark/${OSM_FILE}`,
  path: pathOf(OSM_FILE),
  made: (path) => withFile(path, dayOfOsm),
};
export const OSM_PATH = OSM.path;

/** The commit that `test/meshguide.json` is made from, as the README says, and its day. */
const COMMIT = '9a5d7f5fd210d863067f87581e75eaf562327d71';
const COMMITTED = '2026-11-11';

const meshguide = (folder: string, file: string): Download => ({
  url: `https://raw.githubusercontent.com/twinoak/meshguide.dk/${COMMIT}/${folder}${file}`,
  path: pathOf(file),
  made: (path) => {
    readShapes(path);
    return COMMITTED;
  },
});
const AREAS = meshguide('', 'regions.json');
const POSTCODES = [meshguide('postnumre/', 'fyn.json'), meshguide('postnumre/', 'sjaelland.json')];

export const DATASETS: Dataset[] = [
  {
    what: 'Kommuner, regioner, the territory, the coast, addresses for the postcodes in names, towns, villages and districts',
    name: 'OpenStreetMap, Denmark, by Geofabrik',
    url: 'https://download.geofabrik.de/europe/denmark.html',
    licence: { name: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/' },
    files: [
      'areas.json',
      'areas.postnummer.json',
      'places.json',
      'zones.json',
      'zones.postnummer.json',
    ],
    downloads: [OSM],
  },
  {
    what: 'Hand-drawn areas, and which postcodes have a layer',
    name: 'meshguide.dk',
    url: 'https://meshguide.dk/',
    licence: {
      name: 'WTFPL 2',
      url: 'https://github.com/twinoak/meshguide.dk/blob/main/LICENSE',
    },
    files: ['areas.omrade.json', 'zones.omrade.json', 'zones.postomrade.json'],
    downloads: [AREAS],
  },
  {
    what: 'The shapes of the postcodes with a layer, simplified by meshguide.dk',
    name: 'Danmarks Adressers Web API (DAWA), by way of meshguide.dk',
    url: 'https://dataforsyningen.dk/',
    licence: {
      name: 'Vilkår for brug af frie geografiske data, 2022-12-01',
      url: 'https://dataforsyningen.dk/asset/PDF/rettigheder_vilkaar/Vilk%C3%A5r%20for%20brug%20af%20frie%20geografiske%20data.pdf',
    },
    files: ['areas.postomrade.json', 'zones.postomrade.json'],
    downloads: POSTCODES,
  },
];

/** By region name. */
type Shapes = Record<
  string,
  { name: string; geometry: { type: string; coordinates: number[][][] | number[][][][] } }
>;

/** Sweden's, which comes across the border. */
const NOT_DENMARK = 'se12';

export const readOmrader = (): Source[] =>
  areasOf(readShapes(AREAS.path)).filter(({ code }) => code !== NOT_DENMARK);

export const readPostomrader = (): Source[] =>
  POSTCODES.flatMap(({ path }) => areasOf(readShapes(path)));

const readShapes = (path: string): Shapes => JSON.parse(readFileSync(path, 'utf8')) as Shapes;

/** Not simplified: only rounded to the five decimals of the data files (CTRY-71). */
export function areasOf(shapes: Shapes): Source[] {
  return Object.entries(shapes).map(([code, { name, geometry }]) => {
    const { type, coordinates } = geometry;
    if (type !== 'Polygon' && type !== 'MultiPolygon') throw new Error(`${code} is a ${type}`);
    const polygons = (type === 'Polygon' ? [coordinates] : coordinates) as number[][][][];
    return { code, name, shape: polygons.map((rings) => rings.map(ringOf)) };
  });
}

/** Without the last position, which has to be the first again. */
function ringOf(positions: number[][]): Ring {
  const points = positions.map(([lon = NaN, lat = NaN]) => round(lon, lat));
  const last = points.pop();
  if (String(points[0]) !== String(last)) throw new Error('a ring is open');
  return points;
}
