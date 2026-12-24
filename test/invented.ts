import type { Airport, CountryData, CountryFile, IndexEntry } from '../src/domain/country';
import type { Polygons, Position } from '../src/domain/geo';

// Two invented countries on the equator (CTRY-31). Moana lies across longitude 180 and has no
// `always`. Okria is east of it, written in longitudes from -180. One degree is 111.195 km.

function ring(west: number, south: number, east: number, north: number): Position[] {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
}

export function square(west: number, south: number, east: number, north: number): Polygons {
  return [[ring(west, south, east, north)]];
}

const about = {
  summary: { en: 'Invented.' },
  convention: { en: 'Agreed on by nobody.' },
  reviewed: '2026-11-25',
  blockNote: 'invented',
};

const settings = {
  frequency: { value: 915.5, source: 'invented' },
  bandwidth: { value: 125, source: 'invented' },
  spreadingFactor: { value: 9, source: 'invented' },
  dutyCycle: { value: 100, source: 'invented' },
};

const radio = {
  name: 'Invented',
  band: null,
  maxDutyCycle: null,
  maxErpDbm: null,
  source: 'invented',
};

const community = [{ kind: 'other', label: { en: 'Nobody' }, url: 'https://example.org/' }];

const sources = [
  {
    what: { en: 'Everything' },
    name: 'Invented',
    url: 'https://example.org/',
    licence: 'CC0 1.0',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    demands: { en: 'Nothing.' },
  },
];

export const moana = {
  format: 1,
  id: 'xa',
  tag: 'xa',
  always: [],
  names: { en: 'Moana', fj: 'Moana Ōkai' },
  languages: ['fj', 'en'],
  about,
  community,
  radio,
  settings,
  place: {
    level: 'vanua',
    gapKm: 'gap',
    describe: ['vanua', 'motu'],
    hint: { en: 'Near enough.' },
  },
  levels: [
    {
      id: 'motu',
      label: { en: 'island' },
      about: { en: 'An island.' },
      tag: 'xa-{code}',
      join: [{ rule: 'inside' }, { rule: 'near', km: 'medium' }],
      default: true,
      limit: { en: 'Neighbouring island' },
    },
    {
      id: 'vanua',
      label: { en: 'land' },
      about: { en: 'A land of an island.' },
      tag: 'xa-{code}',
      parent: 'motu',
      join: [{ rule: 'inside' }, { rule: 'near', km: 'local' }],
      default: true,
      limit: { en: 'Neighbouring land' },
    },
    { id: 'round', label: { en: 'round' }, tag: null, overlaps: true },
    {
      id: 'post',
      label: { en: 'post' },
      about: { en: 'Rounds with the same digit.' },
      tag: 'p{code}',
      join: [{ rule: 'inside' }, { rule: 'beside', of: 'round', km: 'beside' }],
      limit: { en: 'Neighbouring post' },
      limitMax: 25,
    },
    {
      id: 'tapu',
      label: { en: 'tapu' },
      about: { en: 'A tapu. They overlap.' },
      tag: '{code}',
      overlaps: true,
      join: [{ rule: 'inside' }],
    },
    {
      id: 'koro',
      label: { en: 'town' },
      about: { en: 'A town and the land around it.' },
      tag: '{code}',
      join: [{ rule: 'inside' }, { rule: 'radius', km: 'city' }],
    },
    {
      id: 'waqa',
      label: { en: 'airport' },
      about: { en: 'The nearest airport.' },
      tag: '{code}',
      join: [{ rule: 'nearest', of: 'airports' }],
    },
  ],
  abroad: { km: 30, levels: ['vanua', 'motu'], limit: { en: 'Across' } },
  naming: {
    template: 'XA-{round|vanua} {place}',
    place: [{ from: 'places', km: 3, notNamed: 'vanua' }],
    heading: [{ from: 'vanua' }],
  },
  channels: [
    { name: 'moana', region: 'xa' },
    { every: 'motu' },
    { name: 'talanoa', yourOwn: 'motu' },
  ],
  map: { view: [179, -1, 181, 1] },
  search: { levels: ['round'], letters: { ō: 'o' } },
  distances: { city: { value: 20, source: 'invented' } },
  examples: { place: 'Ōkai', coordinates: '0.2, 179.75' },
  sources,
} satisfies CountryFile & Record<string, unknown>;

export const moanaData: CountryData = {
  territory: square(179.5, -0.2, 180.6, 1),
  zones: {
    motu: [
      { code: 'n', name: 'Ōkai' },
      { code: 's', name: 'Sava' },
    ],
    vanua: [
      {
        code: '01',
        name: 'Vaitu',
        area: square(179.6, 0, 180, 0.4),
        in: { motu: ['s'], koro: ['vai'] },
      },
      { code: '02', name: 'Loma', area: square(180, 0, 180.4, 0.4), in: { motu: ['s'] } },
      { code: '03', name: 'Tēvu', area: square(179.6, 0.4, 180, 0.8), in: { motu: ['n'] } },
      {
        code: '04',
        name: 'Rara',
        // With a lagoon.
        area: [[ring(180, 0.4, 180.4, 0.8), ring(180.15, 0.55, 180.25, 0.65)]],
        in: { motu: ['n'] },
      },
    ],
    round: [
      {
        code: '10',
        name: 'Ten',
        area: square(179.6, 0, 179.8, 0.4),
        in: { post: ['1'] },
        beside: { '20': 1.11, '30': 27.8 },
      },
      {
        code: '20',
        name: 'Twenty',
        area: square(179.81, 0, 180, 0.4),
        in: { post: ['2'] },
        beside: { '10': 1.11, '30': 5.56 },
      },
      {
        code: '30',
        name: 'Thirty',
        area: square(180.05, 0, 180.4, 0.4),
        in: { post: ['3'] },
        beside: { '10': 27.8, '20': 5.56 },
      },
    ],
    post: [
      { code: '1', name: 'One' },
      { code: '2', name: 'Two' },
      { code: '3', name: 'Three' },
    ],
    tapu: [
      { code: 'ta', name: 'Ta', area: square(179.6, 0, 180, 0.4) },
      { code: 'ti', name: 'Ti', area: square(179.7, 0.1, 180.1, 0.5) },
    ],
    koro: [
      { code: 'lomo', name: 'Lomo', point: [180.2, 0.75] },
      { code: 'vai', name: 'Vai', point: [179.8, 0.2] },
      { code: 'nuku', name: 'Nuku', point: [179.75, 0.25] },
    ],
  },
};

export const okria = {
  format: 1,
  id: 'xb',
  tag: 'xb',
  parent: 'xp',
  always: [{ region: 'xp', name: { en: 'The Ocean' } }],
  names: { en: 'Okria', qb: 'Окрия' },
  languages: ['qb', 'en'],
  about,
  community,
  radio,
  settings,
  place: { level: 'okres', gapKm: 2, describe: ['okres'], hint: { en: 'Near enough.' } },
  levels: [
    {
      id: 'kraj',
      label: { en: 'shire' },
      about: { en: 'A shire.' },
      tag: 'xb-{code}',
      join: [{ rule: 'inside' }, { rule: 'near', km: 'wide' }],
      limit: { en: 'Neighbouring shire' },
    },
    {
      id: 'okres',
      label: { en: 'district' },
      about: { en: 'A district.' },
      tag: 'xb-{code}',
      parent: 'kraj',
      join: [{ rule: 'inside' }, { rule: 'near', km: 'medium' }],
    },
    {
      id: 'letiste',
      label: { en: 'airport' },
      about: { en: 'The nearest airport.' },
      tag: '{code}',
      join: [{ rule: 'nearest', of: 'airports' }],
    },
  ],
  abroad: { km: 'abroad', levels: ['kraj', 'okres'] },
  naming: {
    template: 'XB{okres}-{place}',
    place: [{ from: 'okres' }],
    heading: [{ from: 'okres' }],
  },
  channels: [{ name: 'okria', region: 'xb' }, { every: 'kraj' }],
  map: { view: [-180, -1, -178, 1] },
  search: { levels: [] },
  examples: { place: 'Малград', coordinates: '0.2, -179.3' },
  sources,
} satisfies CountryFile & Record<string, unknown>;

export const okriaData: CountryData = {
  territory: square(-179.55, -0.1, -179.1, 0.9),
  zones: {
    kraj: [
      { code: 'k1', name: 'Юг' },
      { code: 'k2', name: 'Север' },
    ],
    okres: [
      {
        code: '1',
        name: 'Малград',
        area: square(-179.5, 0, -179.1, 0.4),
        in: { kraj: ['k1'] },
      },
      {
        code: '2',
        name: 'Вышград',
        area: square(-179.5, 0.4, -179.1, 0.8),
        in: { kraj: ['k2'] },
      },
    ],
  },
};

export const index: IndexEntry[] = [
  { id: 'xa', names: { en: 'Moana' }, box: [179.5, -0.2, 180.6, 1], reach: 30 },
  { id: 'xb', names: { en: 'Okria' }, box: [-179.55, -0.1, -179.1, 0.9], reach: 25 },
];

export const airports: Airport[] = [
  { code: 'xaa', name: 'Loma', point: [180.1, 0.2] },
  { code: 'xbb', name: 'Малград', point: [-179.3, 0.3] },
  { code: 'xcc', name: 'Closed', point: [179.8, 0.2], retired: true },
  { code: 'xdd', name: 'In no supported country', point: [179, 0.9] },
];

export const moanaPlaces = [
  ['Lomo', 0, -179.8, 0.75, 'Lomoloma'],
  ['Vai', 1, 179.8, 0.2],
];

export const okriaPlaces = [['Малград', 0, -179.3, 0.3]];

export const fileNames = ['areas.json', 'data.json', 'places.json', 'zones.json'];

export const records = [
  {
    command: 'none',
    datasets: [
      {
        name: 'Invented',
        licence: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
        downloads: [
          {
            url: 'https://example.org/',
            made: null,
            fetched: '2026-11-25',
            sha256: '0'.repeat(64),
          },
        ],
      },
    ],
  },
];
