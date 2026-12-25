// Finland's sources: OpenStreetMap, through Geofabrik, and Statistics Finland's postcode areas. Both
// are free of any account.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rowsOf } from './airports.ts';
import { areasOf } from './dk-sources.ts';
import type { Download } from './download.ts';
import type { Source } from './no-sources.ts';
import { dayOfOsm, withFile } from './osm.ts';
import type { Dataset } from './record.ts';

export const FOLDER = new URL('../../.reference/fi/', import.meta.url);
const pathOf = (file: string): string => fileURLToPath(new URL(file, FOLDER));

/** To take a newer one, give the date of one that Geofabrik has. */
const OSM_FILE = 'finland-261223.osm.pbf';
const OSM: Download = {
  url: `https://download.geofabrik.de/europe/${OSM_FILE}`,
  path: pathOf(OSM_FILE),
  made: (path) => withFile(path, dayOfOsm),
};
export const OSM_PATH = OSM.path;

/** Land only, on the first of January. As CSV, since the service writes the time in its GeoJSON. */
const YEAR = '2026';
const POSTCODES: Download = {
  url: `https://geo.stat.fi/geoserver/postialue/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=postialue:pno_${YEAR}&srsName=EPSG:4326&propertyName=posti_alue,nimi,geom&outputFormat=csv`,
  path: pathOf(`postcodes-${YEAR}.csv`),
  made: (path) => {
    postcodesOf(readFileSync(path, 'utf8'));
    return `${YEAR}-01-01`;
  },
};

export const DATASETS: Dataset[] = [
  {
    what: 'Kunnat, maakunnat, the territory, the coast, towns, villages and districts',
    name: 'OpenStreetMap, Finland, by Geofabrik',
    url: 'https://download.geofabrik.de/europe/finland.html',
    licence: { name: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/' },
    files: ['areas.json', 'places.json', 'zones.json'],
    downloads: [OSM],
  },
  {
    what: 'Postcode areas, for the postcodes in names',
    name: 'Statistics Finland, Paavo postal code areas',
    url: 'https://stat.fi/en/services/statistical-data-services/geographic-data/statistical-areas/postal-code-areas',
    licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    files: ['areas.postinumero.json', 'zones.postinumero.json'],
    downloads: [POSTCODES],
  },
];

export const readPostcodes = (): Source[] => postcodesOf(readFileSync(POSTCODES.path, 'utf8'));

export function postcodesOf(csv: string): Source[] {
  const [head = [], ...rows] = rowsOf(csv);
  const [code, name, geom] = ['posti_alue', 'nimi', 'geom'].map((column) => head.indexOf(column));
  return areasOf(
    Object.fromEntries(
      rows.map((row) => [
        row[code ?? -1] ?? '',
        { name: row[name ?? -1] ?? '', geometry: geometryOf(row[geom ?? -1] ?? '') },
      ]),
    ),
  ).sort((a, b) => (a.code < b.code ? -1 : 1));
}

/** `POLYGON ((24.9 60.1, …))`, the text that the service writes shapes as. */
function geometryOf(text: string): { type: string; coordinates: number[][][] } {
  const [, kind, lists = ''] = /^(POLYGON|MULTIPOLYGON) (\(.+\))$/.exec(text) ?? [];
  if (!kind) throw new Error(`not a shape: ${text.slice(0, 40)}`);
  const json = lists
    .replace(/([-\d.]+) ([-\d.]+)/g, '[$1,$2]')
    .replaceAll('(', '[')
    .replaceAll(')', ']');
  return {
    type: kind === 'POLYGON' ? 'Polygon' : 'MultiPolygon',
    coordinates: JSON.parse(json) as number[][][],
  };
}
