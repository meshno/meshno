// Norway's sources, from Kartverket through Geonorge. All are free of any account.
import { fileURLToPath } from 'node:url';
import { jsonIn, linesIn, type Download } from './download.ts';
import { fromUtm } from './lonlat.ts';
import { round, type Ring, type Shape } from './planar.ts';

export interface Named {
  code: string;
  name: string;
  /** Other official names. */
  names?: string[];
  /** The official full name, where the name is short for it. */
  full?: string;
}

export interface Source extends Named {
  shape: Shape;
}

const HOST = 'https://nedlasting.geonorge.no/geonorge/Basisdata';
export const FOLDER = new URL('../../.reference/no/', import.meta.url);

const download = (folder: string, file: string): Download => ({
  url: `${HOST}/${folder}/${file}.zip`,
  path: fileURLToPath(new URL(`${file}.zip`, FOLDER)),
});
const geoJson = (name: string): Download =>
  download(`${name}/GeoJSON`, `Basisdata_0000_Norge_4258_${name}_GeoJSON`);

const KOMMUNER = geoJson('Kommuner');
const FYLKER = geoJson('Fylker');
const POSTCODES = geoJson('Postnummeromrader');
/** The whole country is only published as a database. */
const SEA = [
  '03_Oslo',
  '11_Rogaland',
  '15_More_og_Romsdal',
  '18_Nordland',
  '31_Ostfold',
  '32_Akershus',
  '33_Buskerud',
  '34_Innlandet',
  '39_Vestfold',
  '40_Telemark',
  '42_Agder',
  '46_Vestland',
  '50_Trondelag',
  '55_Troms',
  '56_Finnmark',
].map((fylke) => download('N100Kartdata/GML', `Basisdata_${fylke}_25833_N100Kartdata_GML`));
const SEA_ZONE = 33;

const CATALOGUE = 'https://kartkatalog.geonorge.no/metadata';
const CC_BY = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };

export const DATASETS = [
  {
    what: 'Kommuner, with the territory, and their names',
    name: 'Administrative enheter kommuner',
    url: `${CATALOGUE}/041f1e6e-bdbc-4091-b48f-8a5990f3cc5b`,
    licence: CC_BY,
    downloads: [KOMMUNER],
  },
  {
    what: 'The names of the fylker',
    name: 'Administrative enheter fylker',
    url: `${CATALOGUE}/6093c8a8-fa80-11e6-bc64-92361f002671`,
    licence: CC_BY,
    downloads: [FYLKER],
  },
  {
    what: 'Postcode areas',
    name: 'Postnummerområder',
    url: `${CATALOGUE}/462a5297-33ef-438a-82a5-07fff5799be3`,
    licence: CC_BY,
    downloads: [POSTCODES],
  },
  {
    what: 'The coast, as the edge of the sea (Havflate)',
    name: 'N100 Kartdata',
    url: `${CATALOGUE}/11a70876-5b21-4cc6-8229-902266c4968f`,
    licence: CC_BY,
    downloads: SEA,
  },
];

interface Feature {
  properties: {
    objtype: string;
    kommunenummer?: string;
    fylkesnummer?: string;
    postnummer?: string;
    poststed?: string;
    administrativenhetnavn?: { navn: string; rekkefolge: string; sprak: string }[];
  };
  geometry: { type: string; coordinates: number[][][][] };
}

export async function readKommuner(): Promise<Source[]> {
  const { features } = (await jsonIn(KOMMUNER.path)) as { features: Feature[] };
  return features
    .filter(({ properties }) => properties.objtype === 'Kommune')
    .map(({ properties, geometry }) => ({
      ...namesOf(properties.kommunenummer, properties.administrativenhetnavn),
      shape: geometry.coordinates.map((rings) => rings.map(ringOf)),
    }))
    .sort(byCode);
}

export async function readFylker(): Promise<Named[]> {
  const { features } = (await jsonIn(FYLKER.path)) as { features: Feature[] };
  return features
    .filter(({ properties }) => properties.objtype === 'Fylke')
    .map(({ properties }) => namesOf(properties.fylkesnummer, properties.administrativenhetnavn))
    .sort(byCode);
}

/** One for each code. Several of the source's features may have the same. */
export async function readPostcodes(): Promise<Source[]> {
  const layers = (await jsonIn(POSTCODES.path)) as Record<
    string,
    {
      features: {
        properties: { postnummer: string; poststed: string };
        geometry: { coordinates: number[][][] };
      }[];
    }
  >;
  const byCodes = new Map<string, Source>();
  for (const { properties, geometry } of layers['postnummeromrader.postnummeromrade']?.features ??
    []) {
    const { postnummer: code } = properties;
    const name = inLowerCase(properties.poststed);
    const zone = byCodes.get(code) ?? { code, name, shape: [] };
    if (zone.name !== name) throw new Error(`${code} has two names: ${zone.name}, ${name}`);
    zone.shape.push(geometry.coordinates.map(ringOf));
    byCodes.set(code, zone);
  }
  return [...byCodes.values()].sort(byCode);
}

export async function readSea(): Promise<Shape> {
  const sea: Shape = [];
  for (const { path } of SEA) for await (const rings of seaIn(path)) sea.push(rings);
  return sea;
}

/** The archives are too large to read whole. */
async function* seaIn(path: string): AsyncGenerator<Ring[]> {
  let rings: Ring[] | null = null;
  for await (const line of linesIn(path, '*N100Arealdekke_GML.gml')) {
    if (line.includes('<app:Havflate ')) rings = [];
    else if (line.includes('</app:Havflate>')) {
      if (rings) yield rings;
      rings = null;
    } else if (rings) {
      const list = /<gml:posList[^>]*>([^<]*)<\/gml:posList>/.exec(line)?.[1];
      if (list !== undefined) rings.push(ringOf(positionsOf(list)));
    }
  }
}

function positionsOf(list: string): number[][] {
  const numbers = list.trim().split(/\s+/).map(Number);
  return Array.from({ length: numbers.length / 2 }, (_, i) =>
    fromUtm(SEA_ZONE, numbers[2 * i] ?? NaN, numbers[2 * i + 1] ?? NaN),
  );
}

const SMALL_WORDS = new Set(['i', 'på']);

/** The post writes its names in capitals: OS I ØSTERDALEN is Os i Østerdalen. */
export function inLowerCase(name: string): string {
  const words = name.toLocaleLowerCase('nb').split(/(?<=[ -])/);
  return words
    .map((word, i) =>
      i > 0 && SMALL_WORDS.has(word.trim())
        ? word
        : word.charAt(0).toLocaleUpperCase('nb') + word.slice(1),
    )
    .join('');
}

/** Without the last position, which is the first again. */
const ringOf = (positions: number[][]): Ring =>
  positions.slice(1).map(([lon = NaN, lat = NaN]) => round(lon, lat));

/** The Norwegian name is shown, and the others are kept for search. */
function namesOf(code = '', official: Feature['properties']['administrativenhetnavn'] = []): Named {
  const inOrder = official.toSorted((a, b) => Number(a.rekkefolge) - Number(b.rekkefolge));
  const name = inOrder.find(({ sprak }) => sprak === 'nor')?.navn;
  if (!code || !name) throw new Error(`no code or no Norwegian name: ${code}`);
  const names = inOrder.map(({ navn }) => navn).filter((other) => other !== name);
  return names.length > 0 ? { code, name, names } : { code, name };
}

export const byCode = (a: Named, b: Named): number => (a.code < b.code ? -1 : 1);
