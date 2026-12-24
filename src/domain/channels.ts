// Which channels a place is offered (CHAN-01 to CHAN-10).
import type { Channel, Country, Text } from './country';
import type { Place } from './geo';
import { locate, regionsAt, type Limits, type Region, type Site } from './regions';

/** Region to the channel name made for it, without `#` (CHAN-21). */
export type ChannelNames = Partial<Record<string, string>>;

export interface Offered {
  /** Without `#`. */
  name: string;
  /** Null: sent without one (CHAN-44). */
  region: string | null;
  /** The country that lists it. */
  country: string;
  label?: string;
  note?: Text;
  /** Advice for visitors, where the region depends on where the user is (CHAN-09). */
  roam?: Text;
  /** A neighbour's distance (CHAN-09). */
  km?: number;
}

const isNeighbour = ({ why }: Region): boolean => why.kind === 'near';

/** In the order of CHAN-05, each name once (CHAN-08). Null where no country holds the place. */
export function channelsAt(
  place: Place,
  site: Site,
  names: ChannelNames,
  limits: Limits = {},
): Offered[] | null {
  const location = locate(place, site);
  const regions = regionsAt(place, site, limits);
  if (!location || !regions) return null;
  // CHAN-10.
  const carried = regions.filter(({ zone }) => !zone || 'level' in zone);
  const home = location.country;
  const own = carried.filter(({ country }) => country === home.file.id);
  const later: Offered[] = [];
  const offered = home.file.channels.flatMap((channel) => {
    const neighbours: Offered[] = [];
    const found = homeChannel(channel, own, carried, names, home, neighbours);
    later.push(...neighbours);
    return found;
  });
  const abroad = [...new Set(carried.map(({ country }) => country))]
    .filter((id) => id !== home.file.id)
    .flatMap((id) => {
      const country = site.countries.find(({ file }) => file.id === id);
      return country ? acrossBorder(country, carried, names) : [];
    });
  const seen = new Set<string>();
  return [...offered, ...later, ...abroad].filter(({ name }) => {
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
}

/** The channels it gives in its place; an `every` puts its neighbours' in `neighbours`. */
function homeChannel(
  channel: Channel,
  own: Region[],
  carried: Region[],
  names: ChannelNames,
  home: Country,
  neighbours: Offered[],
): Offered[] {
  const country = home.file.id;
  if ('every' in channel) {
    const { every, note } = channel;
    const inPlace: Offered[] = [];
    for (const region of own.filter(({ level }) => level === every)) {
      const name = names[region.name];
      if (name === undefined) continue;
      const found = { name, region: region.name, country, ...(note && { note }) };
      if (isNeighbour(region)) neighbours.push({ ...found, km: kmOf(region) });
      else inPlace.push(found);
    }
    return inPlace;
  }
  const { name, label, note, roam } = channel;
  const shown = { name, country, ...(label && { label }), ...(note && { note }) };
  if ('region' in channel) {
    if (channel.region === null) return [{ ...shown, region: null }];
    const region = carried.find((one) => one.name === channel.region);
    return region ? [{ ...shown, region: region.name, ...kmIf(region) }] : [];
  }
  const region =
    'firstOf' in channel
      ? channel.firstOf.map((wanted) => carried.find((one) => one.name === wanted)).find(Boolean)
      : own.find((one) => one.level === channel.yourOwn && !isNeighbour(one));
  return region ? [{ ...shown, region: region.name, ...kmIf(region), ...(roam && { roam }) }] : [];
}

/** CHAN-07: its own channel, then one for each of its regions the place carries. */
function acrossBorder({ file }: Country, carried: Region[], names: ChannelNames): Offered[] {
  const listed = (region: string): Extract<Channel, { region: string | null }> | undefined =>
    file.channels.find(
      (channel): channel is Extract<Channel, { region: string | null }> =>
        'region' in channel && channel.region === region,
    );
  const noteOf = (level: string): Text | undefined =>
    file.channels.find(
      (channel): channel is Extract<Channel, { every: string }> =>
        'every' in channel && channel.every === level,
    )?.note;
  const theirs = carried.filter(({ country }) => country === file.id);
  const first = theirs.filter(({ name }) => name === file.tag);
  const rest = theirs.filter(({ name }) => name !== file.tag);
  return [...first, ...rest].flatMap((region): Offered[] => {
    const channel = listed(region.name);
    const at = { region: region.name, country: file.id, ...kmIf(region) };
    if (channel) {
      const { name, label, note } = channel;
      return [{ name, ...at, ...(label && { label }), ...(note && { note }) }];
    }
    const name = names[region.name];
    const note = noteOf(region.level);
    return name === undefined ? [] : [{ name, ...at, ...(note && { note }) }];
  });
}

const kmOf = ({ why }: Region): number => ('km' in why ? why.km : 0);
const kmIf = (region: Region): { km?: number } => (isNeighbour(region) ? { km: kmOf(region) } : {});

/** The first 16 bytes of the SHA-256 of the name with `#`, in hex (CHAN-40). */
export function keyOf(name: string): string {
  return [...sha256(new TextEncoder().encode(`#${name}`)).slice(0, 16)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

const ROUND = Uint32Array.from(
  { length: 64 },
  (_, i) => (fraction(primes(64)[i] ?? 2, 3) * 2 ** 32) >>> 0,
);
const START = Uint32Array.from(
  { length: 8 },
  (_, i) => (fraction(primes(8)[i] ?? 2, 2) * 2 ** 32) >>> 0,
);

/** FIPS 180-4, made here: the browser's own is only there on https (`crypto.subtle`). */
export function sha256(bytes: Uint8Array): Uint8Array {
  const length = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(length);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(length - 8, Math.floor(bytes.length / 2 ** 29));
  view.setUint32(length - 4, (bytes.length * 8) >>> 0);
  const hash = START.slice();
  const w = new Uint32Array(64);
  const right = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
  for (let at = 0; at < length; at += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = view.getUint32(at + i * 4);
      else {
        const [a = 0, b = 0, c = 0, d = 0] = [w[i - 15], w[i - 2], w[i - 16], w[i - 7]];
        const s0 = right(a, 7) ^ right(a, 18) ^ (a >>> 3);
        const s1 = right(b, 17) ^ right(b, 19) ^ (b >>> 10);
        w[i] = c + s0 + d + s1;
      }
    }
    let [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = hash;
    for (let i = 0; i < 64; i++) {
      const t1 =
        h +
        (right(e, 6) ^ right(e, 11) ^ right(e, 25)) +
        ((e & f) ^ (~e & g)) +
        (ROUND[i] ?? 0) +
        (w[i] ?? 0);
      const t2 = (right(a, 2) ^ right(a, 13) ^ right(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + t1) >>> 0, c, b, a, (t1 + t2) >>> 0];
    }
    [a, b, c, d, e, f, g, h].forEach((value, i) => (hash[i] = (hash[i] ?? 0) + value));
  }
  const out = new Uint8Array(32);
  const result = new DataView(out.buffer);
  hash.forEach((value, i) => {
    result.setUint32(i * 4, value);
  });
  return out;
}

function primes(count: number): number[] {
  const found: number[] = [];
  for (let n = 2; found.length < count; n++) if (found.every((p) => n % p !== 0)) found.push(n);
  return found;
}

/** The fraction of a root, whose first 32 bits are the constants. */
function fraction(n: number, root: number): number {
  return n ** (1 / root) % 1;
}

/** What the MeshCore app opens (CHAN-41, CHAN-42); `withRegion` false leaves it out (CHAN-43). */
export function linkOf(
  name: string,
  key: string,
  region: string | null,
  withRegion = true,
): string {
  const scope = region !== null && withRegion ? `&region_scope=${encodeURIComponent(region)}` : '';
  return `meshcore://channel/add?name=${encodeURIComponent(`#${name}`)}&secret=${key}${scope}`;
}
