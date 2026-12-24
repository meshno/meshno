// Makes Norway's areas and zones in `countries/no` (chapter 03). To run, from the project's folder:
// node --max-old-space-size=12000 tools/data/no.ts
// The downloads, about 1.7 GB, go to `.reference/no` and stay there. Delete one and its entry in
// `data.json` to take a new edition of it. The same downloads give the same files.
// Cities and landsdeler are taken from `points.json`, which `tools/data/points.ts` makes first.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { areasOf, buildAreas, checkAccuracy, edgesBetween, LIMITS, SEA } from './build.ts';
import { lines } from './encode.ts';
import {
  DATASETS,
  FOLDER,
  readFylker,
  readKommuner,
  readPostcodes,
  readSea,
} from './no-sources.ts';
import { overlay, type Laid } from './overlay.ts';
import { edgesOf } from './planar.ts';
import type { City, Landsdel } from './points-cities.ts';
import { record } from './record.ts';
import { widenSea } from './widen.ts';

const OUT = new URL('../../countries/no/', import.meta.url);
const COMMAND = 'node --max-old-space-size=12000 tools/data/no.ts';

/** Less of a kommune than this in a postcode is where two sources draw one border a little apart. */
const SLIVER_M2 = 10_000;

export async function layNorway(): Promise<Laid[]> {
  const kommuner = edgesOf((await readKommuner()).map(({ code, shape }) => [code, shape]));
  const postcodes = edgesOf((await readPostcodes()).map(({ code, shape }) => [code, shape]));
  const sea = edgesOf([[SEA, await readSea()]]);
  return overlay([kommuner, postcodes], widenSea(sea, kommuner));
}

/** Land only. The sea out to the territorial border is one face. */
export const kommuneOf = ([kommune = '', , covered]: string[]): string =>
  kommune && covered ? SEA : kommune;

/** Only in the kommuner: the source has Svalbard's and Jan Mayen's postcodes too. */
export const postcodeOf = ([kommune = '', postcode = '', covered]: string[]): string =>
  kommune && covered ? SEA : kommune && postcode;

const bothOf = ([kommune = '', postcode = '', covered]: string[]): string =>
  covered || !kommune ? '' : `${postcode} ${kommune}`;

/** The kommuner that each postcode has ground in. */
function kommunerByPostcode(laid: Laid[]): Map<string, string[]> {
  const found = new Map<string, { kommune: string; area: number }[]>();
  for (const [both, area] of areasOf(edgesBetween(laid, bothOf))) {
    const [postcode, kommune] = both.split(' ');
    if (!postcode || !kommune) continue;
    found.set(postcode, [...(found.get(postcode) ?? []), { kommune, area }]);
  }
  return new Map(
    [...found].map(([postcode, list]) => {
      const most = Math.max(...list.map(({ area }) => area));
      const ground = list.filter(({ area }) => area >= SLIVER_M2 || area === most);
      return [postcode, ground.map(({ kommune }) => kommune).sort()];
    }),
  );
}

interface Points {
  by: City[];
  landsdel: Landsdel[];
}

export function groupsOf(kommune: string, { by, landsdel }: Points): Record<string, string[]> {
  const cities = by.filter(({ members }) => members.includes(kommune));
  const parts = landsdel.filter(({ kommuner }) => kommuner.includes(kommune));
  return {
    landsdel: parts.map(({ code }) => code),
    fylke: [kommune.slice(0, 2)],
    ...(cities.length > 0 && { by: cities.map(({ code }) => code) }),
  };
}

function write(name: string, data: object): void {
  writeFileSync(new URL(name, OUT), `${lines(data, 2)}\n`);
}

async function main(): Promise<void> {
  mkdirSync(FOLDER, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const recorded = await record(COMMAND, DATASETS, fileURLToPath(new URL('data.json', OUT)));
  const laid = await layNorway();

  const kommuneEdges = edgesBetween(laid, kommuneOf);
  const kommuneAreas = buildAreas(kommuneEdges, 'kommune', LIMITS, true);
  checkAccuracy('kommune', kommuneEdges, kommuneAreas);
  const postcodeEdges = edgesBetween(laid, postcodeOf);
  const postcodeAreas = buildAreas(postcodeEdges, 'postnummer', LIMITS, false);
  checkAccuracy('postnummer', postcodeEdges, postcodeAreas);

  const within = kommunerByPostcode(laid);
  const { by, landsdel } = JSON.parse(readFileSync(new URL('points.json', OUT), 'utf8')) as Points;
  write('areas.json', kommuneAreas);
  write('areas.postnummer.json', postcodeAreas);
  write('zones.json', {
    landsdel: landsdel.map(({ code, name }) => ({ code, name })),
    fylke: await readFylker(),
    kommune: (await readKommuner()).map(({ code, name, names }): object => ({
      code,
      name,
      ...(names && { names }),
      in: groupsOf(code, { by, landsdel }),
    })),
    by: by.map(({ code, name, point }) => ({ code, name, point })),
  });
  write('zones.postnummer.json', {
    postnummer: (await readPostcodes()).flatMap(({ code, name }) => {
      const kommune = within.get(code);
      return kommune ? [{ code, name, in: { kommune } }] : [];
    }),
  });
  write('data.json', recorded);
}

if (import.meta.main) await main();
