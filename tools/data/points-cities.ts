import type { Position } from '../../src/domain/geo.ts';
import type { Place } from './points-places.ts';

/** SSB's table 04859, as JSON-stat: one value for each urban area. */
export interface Table {
  updated: string;
  dimension: {
    TettSted: { category: { index: Record<string, number>; label: Record<string, string> } };
    Tid: { category: { index: Record<string, number> } };
  };
  value: (number | null)[];
}

/** SSB's classifications (Klass). */
export interface Version {
  name: string;
  lastModified: string;
  classificationItems: { code: string; name: string }[];
}
export interface Correspondence {
  name: string;
  lastModified: string;
  correspondenceMaps: { sourceCode: string; targetCode: string }[];
}

export interface UrbanArea {
  name: string;
  residents: number;
  kommuner: string[];
}

export interface City {
  code: string;
  name: string;
  point: Position;
  members: string[];
}

export interface Landsdel {
  code: string;
  name: string;
  kommuner: string[];
}

const RESIDENTS = 40_000;
/** Oslo's urban area reaches into it, so it needs no city of its own. */
const AKERSHUS = '32';
const BY_HAND = 'Kirkenes';

/** The register has three points for Porsgrunn. Two are 1 km from its centre, this is the other. */
const CENTRES = new Map<string, Position>([['Porsgrunn', [9.6561, 59.14054]]]);

/** The traditional five. */
const LANDSDELER = [
  { code: 'vest', name: 'Vestlandet', fylker: ['11', '46'] },
  { code: 'ost', name: 'Østlandet', fylker: ['03', '31', '32', '33', '34', '39', '40'] },
  { code: 'sor', name: 'Sørlandet', fylker: ['42'] },
  { code: 'midt', name: 'Midt-Norge', fylker: ['15', '50'] },
  { code: 'nord', name: 'Nord-Norge', fylker: ['18', '55', '56'] },
];
/** SSB's economic regions of Møre og Romsdal that are in Vestlandet. */
const SUNNMORE = ['15001', '15002', '15003', '15004'];

/** Code to name, without the one for "not given". */
export function kommunerOf(version: Version): Map<string, string> {
  return new Map(
    version.classificationItems
      .filter(({ code }) => code !== '9999')
      .map(({ code, name }) => [code, name]),
  );
}

export function urbanAreasOf(table: Table, { correspondenceMaps }: Correspondence): UrbanArea[] {
  const { index, label } = table.dimension.TettSted.category;
  return Object.entries(index)
    .map(([code, at]) => ({
      name: label[code] ?? '',
      residents: table.value[at] ?? 0,
      kommuner: correspondenceMaps
        .filter(({ sourceCode }) => sourceCode === code)
        .map(({ targetCode }) => targetCode),
    }))
    .filter(({ kommuner }) => kommuner.length > 0);
}

/** The rule in chapter 03, "Made by rule". */
export function citiesOf(
  areas: UrbanArea[],
  places: Place[],
  kommuner: Map<string, string>,
): City[] {
  const towns = areas
    .filter(({ residents }) => residents >= RESIDENTS)
    .flatMap((area) => townsOf(area, places));
  const served = new Set([AKERSHUS, ...towns.flatMap(({ place }) => fylkerOf(place.kommuner))]);
  for (const fylke of fylkerOf([...kommuner.keys()])) {
    if (!served.has(fylke)) towns.push(...townsOf(largestIn(fylke, areas), places));
  }
  towns.push(...areas.filter(({ name }) => name === BY_HAND).flatMap((a) => townsOf(a, places)));
  return towns
    .map(({ name, place }) => ({
      code: `no-${ascii(name)}`,
      name,
      point: CENTRES.get(name) ?? place.point,
      members: place.kommuner.filter((code) => isNamed(kommuner.get(code) ?? '', name)),
    }))
    .sort((a, b) => (a.code < b.code ? -1 : 1));
}

/** Each town of a joined area, such as Porsgrunn/Skien, from the register. */
function townsOf({ name, kommuner }: UrbanArea, places: Place[]): { name: string; place: Place }[] {
  return name.split('/').map((town) => {
    const place = places.find(
      ({ names, rank, kommuner: in_ }) =>
        rank === 0 && names[0] === town && in_.some((code) => kommuner.includes(code)),
    );
    if (!place) throw new Error(`the register has no town ${town}`);
    return { name: town, place };
  });
}

function largestIn(fylke: string, areas: UrbanArea[]): UrbanArea {
  return areas
    .filter(({ kommuner }) => kommuner.some((code) => code.startsWith(fylke)))
    .reduce((largest, area) => (area.residents > largest.residents ? area : largest));
}

function fylkerOf(kommuner: string[]): string[] {
  return [...new Set(kommuner.map((code) => code.slice(0, 2)))];
}

/** SSB gives every official name of a kommune: "Trondheim - Tråante". */
function isNamed(kommune: string, name: string): boolean {
  return kommune.split(' - ').includes(name);
}

function ascii(name: string): string {
  const code = name
    .toLowerCase()
    .replaceAll('æ', 'ae')
    .replaceAll('ø', 'o')
    .replaceAll('å', 'a')
    .replaceAll(' ', '-');
  if (!/^[a-z-]+$/.test(code)) throw new Error(`no code for ${name}`);
  return code;
}

/** Every kommune in exactly one. */
export function landsdelerOf(kommuner: string[], regions: Correspondence): Landsdel[] {
  const sunnmore = new Set(
    regions.correspondenceMaps
      .filter(({ sourceCode }) => SUNNMORE.includes(sourceCode))
      .map(({ targetCode }) => targetCode),
  );
  for (const code of sunnmore) {
    if (!kommuner.includes(code)) throw new Error(`Sunnmøre: no kommune ${code}`);
  }
  const landsdelOf = (kommune: string): string => {
    if (sunnmore.has(kommune)) return 'vest';
    const found = LANDSDELER.find(({ fylker }) => fylker.includes(kommune.slice(0, 2)));
    if (!found) throw new Error(`kommune ${kommune} is in no landsdel`);
    return found.code;
  };
  return LANDSDELER.map(({ code, name }) => ({
    code,
    name,
    kommuner: kommuner.filter((kommune) => landsdelOf(kommune) === code).sort(),
  }));
}
