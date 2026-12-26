// Makes the simulated mesh's nodes, `countries/nodes.json`: invented, near listed places and on
// real hills, with what the land takes between them (`tools/terrain.ts`). Asks the tile host for
// Mapterhorn's heights and keeps them in `.reference/heights/`. To run, from the project's folder,
// also when a country is added: node tools/nodes.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { runnerImport } from 'vite';
import type { CountryFile, IndexEntry, ListedPlace } from '../src/domain/country.ts';
import { kmToPoint, type Place } from '../src/domain/geo.ts';
import { MAP_HOST } from '../src/map/host.ts';
import { DISTURBS, lowestSnr, snrOf } from '../src/sim/radio.ts';
import type { MadeNode, MadeNodes } from '../src/sim/nodes.ts';
import { lossOver, type Antenna } from './terrain.ts';

/**
 * How far apart repeaters stand, km, by how far they are from where a demo begins: close enough there
 * for its smallest region to have some, and few enough elsewhere to be followed.
 */
const APART: readonly (readonly [within: number, town: number, hill: number])[] = [
  [15, 6, 10],
  [25, 20, 20],
  [Infinity, 70, 50],
];
const SEED = 2;
/** Of the antenna, m, and of what stands round it, dB from and to. */
const MAST = { town: 8, hill: 12, companion: 1.5 };
const CLUTTER = { town: [4, 13], hill: [0, 4], companion: [14, 14] } as const;
/** How much a link differs from the model, dB (standard deviation). */
const SPREAD = 4;
/** A link is planned with this much over the lowest SNR, dB. */
const MARGIN = 5;
/** And one that joins cities with this much, so that it holds whatever the spread makes of it. */
const MARGIN_OF_CHAIN = 5;
/** Nothing is heard further away, km. */
const FURTHEST = 200;
/** The highest point is looked for in squares of this, km. */
const SQUARE = 8;
/** How far from a listed place a hill may be, so that it stands in a country where people live. */
const NEAR = 12;
/** What a hill is worth to one that hears none yet, one, or two. */
const WORTH = [1, 0.8, 0.3];
/** And one that joins two that do not reach each other; from this much on it is worth having. */
const JOINS = 1;
const LEAST_WORTH = 2;
/** The largest cities of each country, this far apart, are joined over the hills, km. */
const CITIES = 4;
const CITIES_APART = 100;
/** Between two of them hills are looked at that make the way this much longer at most. */
const DETOUR = 1.15;
/** One in squares of this is enough to choose from, and no link is longer, km. */
const PEAKS = 16;
const LEAP = 130;

const KM_PER_DEGREE = 111.195;

const read = (path: string): unknown => JSON.parse(readFileSync(`countries/${path}`, 'utf8'));
const load = async <T>(path: string): Promise<T> =>
  (await runnerImport<T>(path, { configFile: false })).module;

const { nodesText, readFiles, siteOf } = await load<typeof import('./site')>('./tools/site.ts');
const { locate } = await load<typeof import('../src/domain/regions')>('./src/domain/regions.ts');
const every = siteOf(readFiles());

const countries = (read('index.json') as IndexEntry[])
  .filter(({ lab }) => !lab)
  .map(({ id }) => ({
    id,
    file: read(`${id}.json`) as CountryFile,
    places: read(`${id}/places.json`) as ListedPlace[],
  }))
  // One without a place for the demos to begin has no nodes.
  .filter(({ file }) => file.examples.story);
const senders = countries.flatMap(({ id, file: { examples } }) => {
  const { story } = examples;
  return story
    ? [{ country: id, name: story.place, lat: story.coordinates[0], lon: story.coordinates[1] }]
    : [];
});
const radios = new Set(
  countries.map(({ file: { settings } }) =>
    [settings.frequency, settings.bandwidth, settings.spreadingFactor]
      .map((one) => String(one?.value))
      .join(),
  ),
);
if (radios.size !== 1) throw new Error('the countries do not share their radio settings');
const [mhz = NaN, bandwidth = NaN, spreadingFactor = NaN] = [...radios]
  .join()
  .split(',')
  .map(Number);
const { txPower } = every.defaults.settings as { txPower: number };
const lowest = lowestSnr(spreadingFactor);
const snr = (loss: number): number => snrOf(txPower, loss, bandwidth);

/** Park and Miller's, so that the same is made again. */
let state = SEED;
const random = (): number => (state = (state * 48271) % 2147483647) / 2147483647;
const between = ([low, high]: readonly [number, number]): number => low + random() * (high - low);
const normal = (): number =>
  Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

// The heights.

const ZOOM = 8;
const TILE = 512;
const tiles = new Map<string, Int16Array>();
const pixelOf = ({ lat, lon }: Place): [number, number] => {
  const size = 2 ** ZOOM * TILE;
  const y = Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI;
  return [((lon + 180) / 360) * size, ((1 - y) / 2) * size];
};
const heightAt = (x: number, y: number): number => {
  const tile = tiles.get(`${String(Math.floor(x / TILE))}/${String(Math.floor(y / TILE))}`);
  return Math.max(0, tile?.[(y % TILE) * TILE + (x % TILE)] ?? 0);
};
function heights(place: Place): number {
  const [px, py] = pixelOf(place);
  const [x, y] = [Math.floor(px - 0.5), Math.floor(py - 0.5)];
  const [right, below] = [px - 0.5 - x, py - 0.5 - y];
  return (
    (heightAt(x, y) * (1 - right) + heightAt(x + 1, y) * right) * (1 - below) +
    (heightAt(x, y + 1) * (1 - right) + heightAt(x + 1, y + 1) * right) * below
  );
}

/** The tiles round every listed place, and those between. */
async function loadHeights(): Promise<void> {
  const folder = '.reference/heights';
  mkdirSync(folder, { recursive: true });
  const names = new Set<string>();
  for (const [, , lon, lat] of countries.flatMap(({ places }) => places)) {
    const [px, py] = pixelOf({ lat, lon });
    for (const x of [-TILE / 2, 0, TILE / 2])
      for (const y of [-TILE / 2, 0, TILE / 2])
        names.add(`${String(Math.floor((px + x) / TILE))}/${String(Math.floor((py + y) / TILE))}`);
  }
  // The browser reads the pictures, as the project has no other decoder.
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const name of names) {
      const path = `${folder}/${String(ZOOM)}-${name.replace('/', '-')}.webp`;
      if (!existsSync(path)) {
        const url = `https://${MAP_HOST}/tiles/elevation-raster/${String(ZOOM)}/${name}`;
        const response = await fetch(url);
        if (response.status === 404) continue;
        if (!response.ok) throw new Error(`${url}: ${String(response.status)}`);
        writeFileSync(path, new Uint8Array(await response.arrayBuffer()));
      }
      const decoded = await page.evaluate(async (picture) => {
        const blob = await (await fetch(`data:image/webp;base64,${picture}`)).blob();
        const bitmap = await createImageBitmap(blob, {
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        });
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
        if (!canvas) throw new Error('no canvas');
        canvas.drawImage(bitmap, 0, 0);
        const { data } = canvas.getImageData(0, 0, bitmap.width, bitmap.height);
        let text = '';
        // Terrarium: red × 256 + green − 32768, m.
        for (let i = 0; i < data.length; i += 4)
          text += String.fromCharCode((data[i] ?? 0) * 256 + (data[i + 1] ?? 0));
        return text;
      }, readFileSync(path).toString('base64'));
      if (decoded.length !== TILE * TILE) throw new Error(`${name} is not ${String(TILE)} px`);
      tiles.set(
        name,
        Int16Array.from(decoded, (one) => one.charCodeAt(0) - 32768),
      );
    }
  } finally {
    await browser.close();
  }
}

// The nodes.

interface Sited extends Antenna {
  kind: MadeNode['kind'];
  name: string;
  country: string;
}
const kmBetween = (a: Place, b: Place): number => kmToPoint(a, [b.lon, b.lat]);
/** What the land takes, or null where nothing is heard. */
function lossOf(a: Antenna, b: Antenna): number | null {
  // Quick to see, before the way there on the globe is reckoned.
  if (Math.abs(a.lat - b.lat) * KM_PER_DEGREE > FURTHEST || kmBetween(a, b) > FURTHEST) return null;
  const loss = lossOver(heights, a, b, mhz);
  return snr(loss) >= lowest - DISTURBS ? loss : null;
}
const isLinked = (a: Antenna, b: Antenna, margin = MARGIN): boolean => {
  const loss = lossOf(a, b);
  return loss !== null && snr(loss) >= lowest + margin;
};

/** How far from others a repeater at a place stands, in a town and on a hill. */
function apartAt(place: Place): { town: number; hill: number } {
  const km = Math.min(...senders.map((one) => kmBetween(one, place)));
  const [, town, hill] = APART.find(([within]) => km <= within) ?? [0, 0, 0];
  return { town, hill };
}

/** Within a km of a listed place, on land. */
function near([name, , lon, lat]: ListedPlace, country: string): Sited {
  for (;;) {
    const at = {
      lat: lat + between([-1, 1]) / KM_PER_DEGREE,
      lon: lon + between([-1, 1]) / (KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180)),
    };
    if (heights(at) < 1 && random() < 0.95) continue;
    return {
      ...{ ...at, kind: 'town', name, country },
      ...{ mast: MAST.town, clutter: between(CLUTTER.town) },
    };
  }
}

const five = (degrees: number): number => Number(degrees.toFixed(5));

/** How many listed places lie within 20 km of one: the size of a city. */
const around = (places: readonly ListedPlace[], [, , lon, lat]: ListedPlace): number =>
  places.filter((one) => kmToPoint({ lat, lon }, [one[2], one[3]]) < 20).length;

/** The largest places first, each as far from the others as it is to be. */
function towns(): Sited[] {
  const chosen: Sited[] = [];
  const listed = countries.flatMap(({ id, places }) =>
    places.map((place) => ({ id, place, size: place[1] === 0 ? around(places, place) : 0 })),
  );
  for (const { id, place } of listed.sort((a, b) => a.place[1] - b.place[1] || b.size - a.size)) {
    const at = { lon: place[2], lat: place[3] };
    const { town } = apartAt(at);
    if (chosen.some((one) => kmBetween(one, at) < town)) continue;
    const site = near(place, id);
    if (locate(site, every)?.country.file.id === id) chosen.push(site);
  }
  return chosen;
}

/** The highest point of each square with a listed place near. */
function hilltops(): Sited[] {
  const squares = new Map<string, { place: ListedPlace; lat: number; lon: number }[]>();
  const listed = countries.flatMap(({ places }) => places);
  const rows = SQUARE / KM_PER_DEGREE;
  const columnsAt = (row: number): number => rows / Math.cos((row * rows * Math.PI) / 180);
  for (const place of listed) {
    const row = Math.floor(place[3] / rows);
    for (let r = row - 1; r <= row + 1; r++) {
      const column = Math.floor(place[2] / columnsAt(r));
      for (let c = column - 1; c <= column + 1; c++) {
        const key = `${String(r)}/${String(c)}`;
        squares.set(key, [
          ...(squares.get(key) ?? []),
          { place, lat: r * rows, lon: c * columnsAt(r) },
        ]);
      }
    }
  }
  return [...squares].flatMap(([key, found]): Sited[] => {
    const [corner] = found;
    if (!corner) return [];
    const width = columnsAt(Number(key.split('/')[0]));
    let top = { lat: corner.lat, lon: corner.lon };
    let highest = -1;
    for (let i = 0; i < 32; i++)
      for (let j = 0; j < 32; j++) {
        const at = { lat: corner.lat + (rows * i) / 32, lon: corner.lon + (width * j) / 32 };
        const height = heights(at);
        if (height > highest) [top, highest] = [at, height];
      }
    const [nearest] = found
      .map(({ place }) => ({ place, km: kmBetween(top, { lon: place[2], lat: place[3] }) }))
      .sort((a, b) => a.km - b.km);
    if (!nearest || nearest.km > NEAR || highest < 5) return [];
    const country = locate(top, every)?.country.file.id;
    if (!countries.some(({ id }) => id === country) || !country) return [];
    const { hill: mast } = MAST;
    const name = nearest.place[0];
    return [{ ...top, kind: 'hill', name, country, mast, clutter: between(CLUTTER.hill) }];
  });
}

/** Which nodes belong together, by links. */
class Groups {
  readonly #parents: number[] = [];
  of(i: number): number {
    const parent = this.#parents[i] ?? i;
    return parent === i ? i : (this.#parents[i] = this.of(parent));
  }
  join(i: number, j: number): void {
    this.#parents[this.of(i)] = this.of(j);
  }
}

/** Each country's largest cities, by how many listed places lie round them: their towns. */
function cities(low: readonly Sited[]): Sited[] {
  return countries.flatMap(({ places }) => {
    const sized = places
      .filter(([, rank]) => rank === 0)
      .map((place) => ({ at: { lat: place[3], lon: place[2] }, size: around(places, place) }))
      .sort((a, b) => b.size - a.size);
    const chosen: Place[] = [];
    for (const { at } of sized)
      if (chosen.length < CITIES && chosen.every((one) => kmBetween(one, at) >= CITIES_APART))
        chosen.push(at);
    // A city whose town was left out for being near a larger one has none to join.
    return chosen.flatMap((at) => low.filter((town) => kmBetween(town, at) < 2));
  });
}

/** Hills that carry a link from one city to another: the fewest, and none of them a long leap. */
function chain(hills: readonly Sited[], from: Sited, to: Sited): Sited[] {
  const straight = kmBetween(from, to);
  const peaks = new Map<string, Sited>();
  for (const hill of hills) {
    if (kmBetween(from, hill) + kmBetween(hill, to) > Math.max(DETOUR * straight, straight + 40))
      continue;
    const key = [hill.lat, hill.lon * Math.cos((hill.lat * Math.PI) / 180)]
      .map((degrees) => Math.floor((degrees * KM_PER_DEGREE) / PEAKS))
      .join();
    const other = peaks.get(key);
    if (!other || heights(hill) > heights(other)) peaks.set(key, hill);
  }
  // Dijkstra's shortest path, where a long link costs more than two short ones.
  const open = new Map(
    [...peaks.values()].map((hill) => [hill, { cost: Infinity, hills: [hill] }]),
  );
  // A chain begins and ends within 30 km of a city, by a hill that hears its town if there is one.
  const near30 = (city: Sited): Sited[] => {
    const near = [...open.keys()].filter((hill) => kmBetween(city, hill) <= 30);
    const heard = near.filter((hill) => isLinked(city, hill, MARGIN_OF_CHAIN));
    return heard.length > 0 ? heard : near;
  };
  const ends = near30(to);
  for (const hill of near30(from)) {
    const way = open.get(hill);
    if (way) way.cost = 0;
  }
  for (;;) {
    let best: [Sited, { cost: number; hills: Sited[] }] | null = null;
    for (const one of open) if (one[1].cost < (best?.[1].cost ?? Infinity)) best = one;
    if (!best) {
      console.log(`no link over the hills for ${straight.toFixed(0)} km`);
      return [];
    }
    const [hill, { cost, hills: way }] = best;
    if (ends.includes(hill)) return way;
    open.delete(hill);
    for (const [next, known] of open) {
      const km = kmBetween(hill, next);
      const dearer = cost + 1 + (km / 60) ** 2;
      if (km > LEAP || dearer >= known.cost || !isLinked(hill, next, MARGIN_OF_CHAIN)) continue;
      known.cost = dearer;
      known.hills = [...way, next];
    }
  }
}

/** The hills that join the cities, each city to the nearest that is joined already. */
function backbone(low: readonly Sited[], hills: readonly Sited[]): Sited[] {
  const [first, ...rest] = cities(low);
  if (!first) return [];
  const joined = [first];
  const chosen = new Set<Sited>();
  while (rest.length > 0) {
    const pairs = rest.flatMap((to) => joined.map((from) => ({ from, to })));
    const { from, to } = pairs.reduce((a, b) =>
      kmBetween(b.from, b.to) < kmBetween(a.from, a.to) ? b : a,
    );
    const links = chain(hills, from, to);
    for (const hill of links) chosen.add(hill);
    console.log(`${kmBetween(from, to).toFixed(0)} km over ${String(links.length)} hills`);
    joined.push(to);
    rest.splice(rest.indexOf(to), 1);
  }
  return [...chosen];
}

/** One hill after another: those that join the cities, then each where it helps the most, by who
 *  hears few yet and what it joins, as long as it is worth it. */
function chooseHills(low: readonly Sited[]): Sited[] {
  const nodes = [...low];
  const heard = low.map(() => 0);
  const groups = new Groups();
  low.forEach((a, i) => {
    low.slice(0, i).forEach((b, j) => {
      if (isLinked(a, b)) groups.join(i, j);
    });
  });
  const hills = hilltops();
  const first = backbone(low, hills);
  let open = hills.map((site) => ({
    site,
    links: low.flatMap((node, i) => (isLinked(site, node) ? [i] : [])),
  }));
  console.log(`${String(open.length)} hilltops to choose from`);
  const worth = ({ links }: (typeof open)[number]): number =>
    links.reduce((sum, i) => sum + (WORTH[heard[i] ?? 9] ?? 0), 0) +
    JOINS * (new Set(links.map((i) => groups.of(i))).size - 1);
  while (open.length > 0) {
    const next = first.shift();
    const best =
      open.find(({ site }) => site === next) ??
      open.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    if (best.site !== next && worth(best) < LEAST_WORTH) break;
    const index = nodes.push(best.site) - 1;
    for (const i of best.links) {
      heard[i] = (heard[i] ?? 0) + 1;
      groups.join(i, index);
    }
    open = open.filter(
      ({ site }) =>
        site !== best.site &&
        (first.includes(site) || kmBetween(site, best.site) >= apartAt(site).hill),
    );
    for (const { site, links } of open) if (isLinked(site, best.site)) links.push(index);
  }
  return nodes.slice(low.length);
}

/** Those that belong to the largest mesh: the others would only stand there. */
function together(nodes: readonly Sited[]): Sited[] {
  const groups = new Groups();
  nodes.forEach((a, i) => {
    nodes.slice(0, i).forEach((b, j) => {
      if (isLinked(a, b)) groups.join(i, j);
    });
  });
  const members = [...Map.groupBy(nodes.keys(), (i) => groups.of(i)).values()];
  const largest = new Set(members.reduce((a, b) => (b.length > a.length ? b : a)));
  return nodes.filter((_, i) => largest.has(i));
}

await loadHeights();
console.log(`${String(tiles.size)} tiles of heights`);
const low = towns();
const nodes: Sited[] = [
  ...together([...low, ...chooseHills(low)]),
  ...senders.map((sender): Sited => ({
    ...{ ...sender, kind: 'companion' },
    ...{ mast: MAST.companion, clutter: between(CLUTTER.companion) },
  })),
];

const losses: MadeNodes['losses'] = nodes.flatMap((a, i) =>
  nodes.slice(0, i).flatMap((b, j): [number, number, number][] => {
    const loss = lossOf(b, a);
    return loss === null ? [] : [[j, i, Math.round(loss + normal() * SPREAD)]];
  }),
);
const keys = new Set<string>();
while (keys.size < nodes.length)
  keys.add(
    Math.floor(random() * 2 ** 24)
      .toString(16)
      .padStart(6, '0'),
  );
const made: MadeNodes = {
  nodes: [...keys].map((key, i): MadeNode => {
    const node = nodes[i];
    if (!node) throw new Error('no node');
    const { kind, name, country, lon, lat } = node;
    const height = Math.round(heights(node));
    return { key, kind, name, country, at: [five(lon), five(lat)], height, regions: [] };
  }),
  losses,
};
writeFileSync('countries/nodes.json', nodesText(made, every));
console.log(`${String(nodes.length)} nodes, ${String(losses.length)} links`);
