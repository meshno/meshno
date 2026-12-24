import type { Position } from '../../src/domain/geo.ts';
import type { Named } from './no-sources.ts';
import type { Place } from './points-places.ts';
import type { UrbanArea } from './se-sources.ts';

export interface City {
  code: string;
  name: string;
  point: Position;
  members: string[];
}

const RESIDENTS = 50_000;

/** Where each län has its seat. */
const SEATS: Record<string, string> = {
  '01': 'Stockholm',
  '03': 'Uppsala',
  '04': 'Nyköping',
  '05': 'Linköping',
  '06': 'Jönköping',
  '07': 'Växjö',
  '08': 'Kalmar',
  '09': 'Visby',
  10: 'Karlskrona',
  12: 'Malmö',
  13: 'Halmstad',
  14: 'Göteborg',
  17: 'Karlstad',
  18: 'Örebro',
  19: 'Västerås',
  20: 'Falun',
  21: 'Gävle',
  22: 'Härnösand',
  23: 'Östersund',
  24: 'Umeå',
  25: 'Luleå',
};

/** Urban areas that SCB names by what has grown together, and the city in them, if there is one. */
const JOINED: Record<string, string | null> = {
  // Suburbs of Stockholm, which has its own.
  'Upplands Väsby och Sollentuna': null,
  'Sundsvall och Timrå': 'Sundsvall',
};

/** The rule in chapter 03, "Made by rule". */
export function citiesOf(
  areas: UrbanArea[],
  places: Place[],
  lan: Named[],
  kommuner: Named[],
): City[] {
  const large = areas.filter(({ residents }) => residents >= RESIDENTS);
  const seats = lan.map(({ code }) => seatIn(code, areas));
  return [...new Set([...large, ...seats])]
    .flatMap(({ name, kommun }) => {
      const city = cityIn(name);
      return city ? [cityOf(city, kommun, places, kommuner)] : [];
    })
    .sort((a, b) => (a.code < b.code ? -1 : 1));
}

function seatIn(lan: string, areas: UrbanArea[]): UrbanArea {
  const found = areas.filter(({ name, kommun }) => name === SEATS[lan] && kommun.startsWith(lan));
  const [seat] = found;
  if (!seat || found.length > 1) throw new Error(`${String(found.length)} seats of län ${lan}`);
  return seat;
}

function cityIn(name: string): string | null {
  const city = JOINED[name];
  if (city === undefined && / och |[/,(]/.test(name)) throw new Error(`which city is ${name}?`);
  return city === undefined ? name : city;
}

function cityOf(name: string, kommun: string, places: Place[], kommuner: Named[]): City {
  const found = places.filter(
    (place) => place.rank <= 1 && place.names[0] === name && place.kommuner.includes(kommun),
  );
  const [place] = found;
  if (!place || found.length > 1) {
    throw new Error(`${String(found.length)} places for ${name} in ${kommun}`);
  }
  return {
    code: codeOf(name),
    name,
    point: place.point,
    members: kommuner.filter((other) => other.name === name).map(({ code }) => code),
  };
}

function codeOf(name: string): string {
  const ascii = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll(' ', '-');
  if (!/^[a-z-]+$/.test(ascii)) throw new Error(`no code for ${name}`);
  return `se-${ascii}`;
}
