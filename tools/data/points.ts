// Norway's places, cities and landsdeler.
// `node tools/data/points.ts` downloads what is missing, and makes them again.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { format } from 'prettier';
import {
  citiesOf,
  kommunerOf,
  landsdelerOf,
  urbanAreasOf,
  type City,
  type Correspondence,
  type Landsdel,
  type Table,
  type Version,
} from './points-cities.ts';
import { checkSame, type DataRecord } from './record.ts';
import { featuresOf, readPlace, rowOf, shownOnce, type Place } from './points-places.ts';

interface Source {
  name: string;
  url: string;
  licence: { name: string; url: string };
  /** As the download. */
  file: string;
}

interface Fetched {
  fetched: string;
}

const ROOT = `${import.meta.dirname}/../..`;
const DOWNLOADS = `${ROOT}/.reference/no-points`;
const FETCHED = `${DOWNLOADS}/fetched.json`;
const RECORD = `${ROOT}/countries/no/points.data.json`;

const CC_BY = {
  licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
};
const KLASS = 'https://data.ssb.no/api/klass/v1';

const SOURCES = {
  register: {
    name: 'Kartverket, the central place name register (SSR), Stedsnavn',
    url: 'https://nedlasting.geonorge.no/geonorge/Basisdata/Stedsnavn/GML/Basisdata_0000_Norge_4258_Stedsnavn_GML.zip',
    ...CC_BY,
    file: 'stedsnavn.zip',
  },
  residents: {
    name: 'Statistics Norway (SSB), table 04859, residents of urban areas, the newest year',
    url: 'https://data.ssb.no/api/pxwebapi/v2/tables/04859/data?lang=no&outputFormat=json-stat2&valuecodes[TettSted]=*&valuecodes[ContentsCode]=Bosatte&valuecodes[Tid]=top(1)',
    ...CC_BY,
    file: '04859.json',
  },
  // Versions by number, as the download is then the same until a newer one is chosen here.
  kommuner: {
    name: 'Statistics Norway (SSB), Klass, kommuner 2026',
    url: `${KLASS}/versions/3262`,
    ...CC_BY,
    file: 'kommuner.json',
  },
  urbanAreas: {
    name: 'Statistics Norway (SSB), Klass, urban areas 2026 to kommuner 2026',
    url: `${KLASS}/correspondencetables/2945`,
    ...CC_BY,
    file: 'urban-areas.json',
  },
  regions: {
    name: 'Statistics Norway (SSB), Klass, economic regions 2024 to kommuner 2024',
    url: `${KLASS}/correspondencetables/1602`,
    ...CC_BY,
    file: 'regions.json',
  },
} satisfies Record<string, Source>;

await main();

async function main(): Promise<void> {
  const fetched = await download(Object.values(SOURCES));
  const sums = sumsOf(Object.values(SOURCES));
  const kommuneVersion = readJson(pathOf(SOURCES.kommuner)) as Version;
  const urbanAreas = readJson(pathOf(SOURCES.urbanAreas)) as Correspondence;
  const regions = readJson(pathOf(SOURCES.regions)) as Correspondence;
  const table = readJson(pathOf(SOURCES.residents)) as Table;
  const kommuner = kommunerOf(kommuneVersion);
  checkYear(table, urbanAreas);

  const { places, edition } = await readRegister(pathOf(SOURCES.register), kommuner);
  const listed = shownOnce(places);
  const by = citiesOf(urbanAreasOf(table, urbanAreas), listed, kommuner);
  const landsdel = landsdelerOf([...kommuner.keys()], regions);
  checkPoints(by, landsdel, kommuner);

  mkdirSync(`${ROOT}/countries/no`, { recursive: true });
  await write(`${ROOT}/countries/no/places.json`, listed.map(rowOf));
  await write(`${ROOT}/countries/no/points.json`, { by, landsdel });
  const editions = {
    register: edition,
    residents: table.updated,
    kommuner: kommuneVersion.lastModified,
    urbanAreas: urbanAreas.lastModified,
    regions: regions.lastModified,
  } satisfies Record<keyof typeof SOURCES, string | null>;
  await write(RECORD, {
    command: 'node tools/data/points.ts',
    datasets: Object.entries(SOURCES).map(([key, { name, url, licence, file }]) => ({
      name,
      licence,
      downloads: [
        {
          url,
          made: editions[key as keyof typeof SOURCES]?.slice(0, 10) ?? null,
          fetched: fetched[file]?.fetched,
          sha256: sums.get(file),
        },
      ],
    })),
  });
  console.log({
    places: places.length,
    shownOnce: listed.length,
    cities: by.length,
    kommuner: kommuner.size,
  });
}

/** What is there already is kept: to fetch it again, delete it. */
async function download(sources: Source[]): Promise<Record<string, Fetched>> {
  mkdirSync(DOWNLOADS, { recursive: true });
  const fetched = existsSync(FETCHED) ? (readJson(FETCHED) as Record<string, Fetched>) : {};
  for (const { url, file } of sources) {
    if (fetched[file] && existsSync(`${DOWNLOADS}/${file}`)) continue;
    const response = await fetch(url, { headers: { accept: 'application/json, */*;q=0.5' } });
    if (!response.ok) throw new Error(`${url}: ${String(response.status)}`);
    writeFileSync(`${DOWNLOADS}/${file}`, Buffer.from(await response.arrayBuffer()));
    fetched[file] = {
      fetched: new Date().toISOString().slice(0, 10),
    };
    writeFileSync(FETCHED, JSON.stringify(fetched, null, 2));
  }
  return fetched;
}

/** By file. Stops if one is not the one that is recorded. */
function sumsOf(sources: Source[]): Map<string, string> {
  const before = existsSync(RECORD) ? (readJson(RECORD) as DataRecord).datasets : [];
  const known = new Map(
    before.flatMap(({ downloads }) => downloads).map(({ url, sha256 }) => [url, sha256]),
  );
  return new Map(
    sources.map((source) => {
      const sum = createHash('sha256')
        .update(readFileSync(pathOf(source)))
        .digest('hex');
      checkSame(pathOf(source), known.get(source.url), sum);
      return [source.file, sum];
    }),
  );
}

/** Unpacked into a pipe, as it is 2.6 GB. */
async function readRegister(
  zip: string,
  kommuner: Map<string, string>,
): Promise<{ places: Place[]; edition: string | null }> {
  const unzip = spawn('unzip', ['-p', zip], { stdio: ['ignore', 'pipe', 'inherit'] });
  const closed = new Promise((resolve, reject) => {
    unzip.on('error', reject);
    unzip.on('close', resolve);
  });
  unzip.stdout.setEncoding('utf8');
  const current = new Set(kommuner.keys());
  const places: Place[] = [];
  let edition: string | null = null;
  for await (const feature of featuresOf(unzip.stdout as AsyncIterable<string>)) {
    edition ??= /<app:datauttaksdato>([^<]*)/.exec(feature)?.[1] ?? null;
    const place = readPlace(feature, current);
    if (place) places.push(place);
  }
  if ((await closed) !== 0) throw new Error(`could not unpack ${zip}`);
  return { places, edition };
}

/** Codes of urban areas change from year to year. */
function checkYear(table: Table, urbanAreas: Correspondence): void {
  const [year = ''] = Object.keys(table.dimension.Tid.category.index);
  if (!urbanAreas.name.startsWith(`Tettstedsinndeling ${year}`)) {
    throw new Error(`the residents are of ${year}, the urban areas are ${urbanAreas.name}`);
  }
}

function checkPoints(by: City[], landsdel: Landsdel[], kommuner: Map<string, string>): void {
  const codes = [...by, ...landsdel].map(({ code }) => code);
  if (new Set(codes).size !== codes.length) throw new Error('a code is there twice');
  if (landsdel.flatMap((one) => one.kommuner).length !== kommuner.size) {
    throw new Error('a kommune is in no landsdel, or in two');
  }
}

function pathOf({ file }: Source): string {
  return `${DOWNLOADS}/${file}`;
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

async function write(path: string, value: unknown): Promise<void> {
  writeFileSync(path, await format(JSON.stringify(value), { parser: 'json', printWidth: 100 }));
}
