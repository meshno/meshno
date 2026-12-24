import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020';
import fileSchema from '../countries/country.schema.json';
import {
  kmOf,
  makeCountry,
  regionName,
  type Airport,
  type CountryData,
  type CountryFile,
  type Defaults,
  type IndexEntry,
  type ListedPlace,
  type ZoneData,
} from '../src/domain/country';
import { makeArea } from '../src/domain/geo';
import { locate } from '../src/domain/regions';

/** What is wrong, in plain words (CTRY-22). */
export interface Problem {
  country: string;
  /** The place in the file. */
  at: string;
  value: unknown;
  what: string;
}

export interface Files {
  index: unknown;
  defaults: unknown;
  airports: unknown;
  /** What the airports are made from (CTRY-24). */
  airportRecords: unknown;
  /** By id. */
  countries: Record<string, CountryFiles>;
}

export interface CountryFiles {
  file: unknown;
  data: unknown;
  /** The names for search: name, rank, longitude, latitude, other names. */
  places: unknown;
  /** What the data is made from (CTRY-24). */
  records: unknown;
  /** The names of its generated files. */
  names: string[];
}

interface DataRecord {
  datasets: { name: string; licence: { name: string }; files?: string[] }[];
}

/** Any kind, read as one. */
type Channel = CountryFile['channels'][number] & {
  name?: string;
  region?: string | null;
  firstOf?: string[];
  yourOwn?: string;
  every?: string;
};

/** What the checks read of a file besides what the site's code does. */
interface WholeFile extends CountryFile {
  channels: Channel[];
}

const position = {
  type: 'array',
  prefixItems: [
    { type: 'number', minimum: -540, maximum: 540 },
    { type: 'number', minimum: -90, maximum: 90 },
  ],
  minItems: 2,
  maxItems: 2,
};
const polygons = {
  type: 'array',
  minItems: 1,
  items: {
    type: 'array',
    minItems: 1,
    items: { type: 'array', minItems: 3, items: position },
  },
};
const code = { type: 'string', minLength: 1 };
const name = { type: 'string', minLength: 1 };

const dataSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['territory', 'zones'],
  properties: {
    territory: polygons,
    zones: {
      type: 'object',
      additionalProperties: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['code', 'name'],
          properties: {
            code,
            name,
            names: { type: 'array', items: name },
            full: name,
            area: polygons,
            point: position,
            in: { type: 'object', additionalProperties: { type: 'array', items: code } },
            beside: { type: 'object', additionalProperties: { type: 'number', minimum: 0 } },
          },
          // ZONE-10
          not: { required: ['area', 'point'] },
        },
      },
    },
  },
};

const placesSchema = {
  type: 'array',
  minItems: 1,
  items: {
    type: 'array',
    prefixItems: [name, { type: 'integer', minimum: 0, maximum: 4 }, ...position.prefixItems],
    minItems: 4,
    items: name,
  },
};

const url = { type: 'string', pattern: '^https://' };
const day = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const recordsSchema = {
  type: 'array',
  minItems: 1,
  items: {
    type: 'object',
    required: ['command', 'datasets'],
    properties: {
      command: name,
      datasets: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          required: ['name', 'licence'],
          // Data is downloaded, with a record of each download, or invented, as a test country's.
          anyOf: [{ required: ['downloads'] }, { required: ['invented'] }],
          properties: {
            name,
            invented: { const: true },
            licence: { type: 'object', required: ['name', 'url'], properties: { name, url } },
            files: { type: 'array', minItems: 1, items: name },
            downloads: {
              type: 'array',
              minItems: 1,
              items: {
                type: 'object',
                required: ['url', 'made', 'fetched', 'sha256'],
                properties: {
                  url,
                  made: { anyOf: [day, { type: 'null' }] },
                  fetched: day,
                  sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' },
                },
              },
            },
          },
        },
      },
    },
  },
};

const airportsSchema = {
  type: 'array',
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['code', 'name', 'point'],
    properties: { code, name, point: position, retired: { type: 'boolean' } },
  },
};

const indexSchema = {
  type: 'array',
  minItems: 1,
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'names', 'box', 'reach'],
    properties: {
      id: { type: 'string', pattern: '^[a-z]{2}$' },
      names: { type: 'object', required: ['en'], additionalProperties: name },
      box: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'number' } },
      reach: { type: 'number', minimum: 0 },
      /** For tests, and shown only with `?lab` (CTRY-32). */
      lab: { const: true },
    },
  },
};

/** What a country may have to give, as there is no default, or where none is needed. */
const MAY_BE_NULL = [
  'frequency',
  'bandwidth',
  'spreadingFactor',
  'dutyCycle',
  'rxGain',
  'guestPassword',
];
const ofFile = (path: string): object => ({ $ref: `country#/properties/${path}` });
const settingNames = Object.keys(fileSchema.properties.settings.properties);
const distance = { type: 'number', minimum: 0 };
const distances = Object.keys(fileSchema.properties.distances.properties);
const letters = { type: 'object', additionalProperties: { type: 'string' } };

const defaultsSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['format', 'area', 'settings', 'distances', 'channels', 'adjust', 'search'],
  properties: {
    format: { const: 1 },
    area: {
      type: 'object',
      additionalProperties: false,
      required: ['name', 'levels'],
      properties: Object.fromEntries(
        ['name', 'levels'].map((key) => [
          key,
          { type: 'object', required: ['en'], additionalProperties: { type: 'string' } },
        ]),
      ),
    },
    settings: {
      type: 'object',
      additionalProperties: false,
      required: settingNames,
      properties: Object.fromEntries(
        settingNames.map((setting) => {
          const value = ofFile(`settings/properties/${setting}/properties/value`);
          return [
            setting,
            MAY_BE_NULL.includes(setting) ? { anyOf: [value, { type: 'null' }] } : value,
          ];
        }),
      ),
    },
    distances: {
      type: 'object',
      additionalProperties: false,
      required: distances,
      properties: Object.fromEntries(distances.map((key) => [key, distance])),
    },
    channels: { type: 'object', properties: { letters } },
    adjust: {
      type: 'object',
      additionalProperties: false,
      required: ['maxKm', 'warnAbove'],
      properties: {
        maxKm: { type: 'number', exclusiveMinimum: 0 },
        warnAbove: { type: 'number', minimum: 1 },
      },
    },
    search: { type: 'object', properties: { letters } },
  },
};

const ajv = new Ajv2020({
  allErrors: true,
  verbose: true,
  strictTypes: false,
  strictRequired: false,
  strictTuples: false,
});
ajv.addSchema(fileSchema, 'country');
const isFile: ValidateFunction<WholeFile> = ajv.compile<WholeFile>(fileSchema);
const isData: ValidateFunction<CountryData> = ajv.compile<CountryData>(dataSchema);
const isPlaces: ValidateFunction<ListedPlace[]> = ajv.compile<ListedPlace[]>(placesSchema);
const isRecords: ValidateFunction<DataRecord[]> = ajv.compile<DataRecord[]>(recordsSchema);
const isDefaults: ValidateFunction<Defaults> = ajv.compile<Defaults>(defaultsSchema);
const isAirports: ValidateFunction<Airport[]> = ajv.compile<Airport[]>(airportsSchema);
const isIndex: ValidateFunction<IndexEntry[]> = ajv.compile<IndexEntry[]>(indexSchema);

/** Level ids that mean something else in a country file or in the site. */
const RESERVED = ['none', 'country', 'always', 'place', 'places'];
const REGION_NAME = /^[-$0-9A-Za-z]{1,30}$/;

/** Everything that is wrong with the countries; the build stops if there is anything. */
export function checkSite({
  index,
  defaults,
  airports,
  airportRecords,
  countries,
}: Files): Problem[] {
  if (!isDefaults(defaults)) return shapeProblems('defaults', '', isDefaults.errors);
  const problems: Problem[] = [];
  const checked: { file: WholeFile; data: CountryData }[] = [];
  for (const [id, { file, data, places, records, names }] of Object.entries(countries)) {
    const wrong = checkFile(file, id);
    if (!isData(data)) wrong.push(...shapeProblems(id, 'data', isData.errors));
    if (!isPlaces(places)) wrong.push(...shapeProblems(id, 'places', isPlaces.errors));
    problems.push(
      ...(isRecords(records)
        ? checkLicences(id, records, names)
        : shapeProblems(id, 'records', isRecords.errors)),
    );
    if (wrong.length === 0 && isFile(file) && isData(data) && isPlaces(places)) {
      const inData = [...checkLimits(file, defaults), ...checkData(file, data)];
      wrong.push(...inData);
      if (inData.length === 0) wrong.push(...checkPlaces(file, data, places, defaults));
      checked.push({ file, data });
    }
    problems.push(...wrong);
  }
  problems.push(...checkSettings('defaults', defaults.settings, []));
  if (!isRecords(airportRecords)) {
    problems.push(...shapeProblems('airports', 'records', isRecords.errors));
  }
  if (!isAirports(airports)) {
    return [...problems, ...shapeProblems('airports', '', isAirports.errors)];
  }
  if (!isIndex(index)) return [...problems, ...shapeProblems('index', '', isIndex.errors)];
  return [
    ...problems,
    ...checkIndex(index, checked, Object.keys(countries), defaults),
    ...checkNames(checked, airports),
  ];
}

/** A country file on its own: CTRY-10 to CTRY-12, CTRY-18, CTRY-20 and CTRY-21. */
export function checkFile(file: unknown, id: string): Problem[] {
  if (!isFile(file)) return shapeProblems(id, '', isFile.errors);
  const settings = Object.fromEntries(
    Object.entries(file.settings).map(([key, setting]) => [key, setting?.value]),
  );
  return [
    ...(file.id === id
      ? []
      : [{ country: id, at: 'id', value: file.id, what: 'is another country' }]),
    ...checkLevels(file),
    ...checkParents(file),
    ...checkChannelList(file),
    ...checkSettings(
      id,
      settings,
      file.levels.filter((level) => level.default).map((level) => level.id),
    ),
    ...checkSources(file),
  ];
}

function shapeProblems(
  country: string,
  root: string,
  errors: ValidateFunction['errors'],
): Problem[] {
  return (errors ?? []).map((error) => ({
    country,
    at: root + error.instancePath,
    value: error.data,
    what: wording(error),
  }));
}

function wording({ message = 'is not valid', keyword, params }: ErrorObject): string {
  if (keyword !== 'additionalProperties') return message;
  return `${message}: ${String(params.additionalProperty)}`;
}

/** CTRY-11. */
function checkLevels(file: WholeFile): Problem[] {
  const ids = file.levels.map(({ id }) => id);
  const { place, abroad, naming, search, channels } = file;
  const sources = [...naming.place, ...naming.heading];
  const named: [string, string | undefined][] = [
    ['place/level', place.level],
    ...[...place.describe, ...(place.show ?? [])].map(at('place')),
    ...abroad.levels.map(at('abroad/levels')),
    ...search.levels.map(at('search/levels')),
    ...channels.flatMap(({ yourOwn, every }) => [yourOwn, every]).map(at('channels')),
    ...sources.map(({ notNamed }) => notNamed).map(at('naming')),
    ...sources.map(({ from }) => (from === 'places' ? undefined : from)).map(at('naming')),
    ...templateLevels(naming.template).map(at('naming/template')),
    ...file.levels.flatMap(({ one }) => one?.among).map(at('levels/one')),
    ...file.levels
      .flatMap(({ join = [] }) =>
        join.map((rule) => (rule.rule === 'beside' ? rule.of : undefined)),
      )
      .map(at('levels/join')),
  ];
  const earlier = file.levels.flatMap((level) => level.earlier ?? []);
  const problem = (where: string, value: unknown, what: string): Problem => ({
    country: file.id,
    at: where,
    value,
    what,
  });
  return [
    ...named
      .filter(([, level]) => level !== undefined && !ids.includes(level))
      .map(([where, level]) => problem(where, level, 'is not a level of the file')),
    ...repeated(ids).map((id) => problem('levels', id, 'is a level more than once')),
    ...ids
      .filter((id) => RESERVED.includes(id))
      .map((id) => problem('levels', id, 'is not free for a level')),
    ...repeated(earlier).map((number) =>
      problem('levels/earlier', number, 'is on more than one level'),
    ),
    ...file.levels
      .filter(({ join = [] }) => join.filter((rule) => 'km' in rule).length > 1)
      .map(({ id }) => problem(`levels/${id}/join`, id, 'has more than one limit')),
    ...file.levels
      .filter((level) => abroad.levels.includes(level.id) && takesAirports(level))
      .map(({ id }) => problem('abroad/levels', id, 'takes the airports')),
  ];
}

const takesAirports = ({ join = [] }: CountryFile['levels'][number]): boolean =>
  join.some((rule) => rule.rule === 'nearest' && rule.of);

/** ZONE-51. */
function checkLimits(file: WholeFile, defaults: Defaults): Problem[] {
  return file.levels.flatMap(({ id, join = [], limitMax }) =>
    join
      .filter((rule) => 'km' in rule)
      .filter(({ km }) => kmOf(km, file, defaults) > (limitMax ?? defaults.adjust.maxKm))
      .map(({ km }) => ({
        country: file.id,
        at: `levels/${id}/limitMax`,
        value: km,
        what: 'is a limit above the highest',
      })),
  );
}

function at(where: string): (value: string | undefined) => [string, string | undefined] {
  return (value) => [where, value];
}

function templateLevels(template: string): string[] {
  return [...template.matchAll(/\{([^}]*)\}/g)]
    .flatMap(([, inside = '']) => inside.split('|'))
    .filter((part) => part !== 'place');
}

/** CTRY-12. */
function checkParents(file: WholeFile): Problem[] {
  const always = file.always.map(({ region }) => region);
  const ids = file.levels.map(({ id }) => id);
  return [
    ...file.levels
      .filter(({ parent }, i) => parent !== undefined && !ids.slice(0, i).includes(parent))
      .map(({ id, parent }) => ({
        country: file.id,
        at: `levels/${id}/parent`,
        value: parent,
        what: 'is not a broader level',
      })),
    ...file.always
      .filter(({ parent }, i) => parent !== undefined && !always.slice(0, i).includes(parent))
      .map(({ region, parent }) => ({
        country: file.id,
        at: `always/${region}/parent`,
        value: parent,
        what: 'is not before it in always',
      })),
    ...(file.parent === undefined || always.includes(file.parent)
      ? []
      : [{ country: file.id, at: 'parent', value: file.parent, what: 'is not in always' }]),
  ];
}

/** CTRY-18: listed once. */
function checkChannelList(file: WholeFile): Problem[] {
  return [
    ...repeated(file.channels.flatMap((channel) => channel.name ?? [])),
    ...repeated(file.channels.flatMap((channel) => channel.every ?? [])),
  ].map((value) => ({ country: file.id, at: 'channels', value, what: 'is listed more than once' }));
}

/** CTRY-20, beyond the schema: SET-26, SET-55, SET-04, TIME-02 and TIME-58. */
function checkSettings(
  country: string,
  { defaultRegion, guestPassword, timing, floodAdvertHours }: Record<string, unknown>,
  defaultLevels: string[],
): Problem[] {
  const problems: Problem[] = [];
  const add = (setting: string, value: unknown, what: string): void => {
    problems.push({ country, at: `settings/${setting}`, value, what });
  };
  if (
    typeof defaultRegion === 'string' &&
    !['none', 'country', ...defaultLevels].includes(defaultRegion)
  ) {
    add('defaultRegion', defaultRegion, 'is not none, country or a level marked default');
  }
  if (typeof guestPassword === 'string') {
    if (new TextEncoder().encode(guestPassword).length > 15) {
      add('guestPassword', guestPassword, 'is longer than 15 bytes');
    }
    if (/\p{Cc}/u.test(guestPassword))
      add('guestPassword', guestPassword, 'has a control character');
    if (guestPassword !== guestPassword.trim()) {
      add('guestPassword', guestPassword, 'has a space at an end');
    }
  }
  if (Array.isArray(timing)) problems.push(...checkTiming(country, timing as number[][]));
  if (Array.isArray(floodAdvertHours)) {
    const [low = 0, high = 0] = floodAdvertHours as number[];
    if (low > high) add('floodAdvertHours', floodAdvertHours, 'ends before it starts');
  }
  return problems;
}

/** TIME-02, with the highest of SET-15 that the schema does not know. */
function checkTiming(country: string, rows: number[][]): Problem[] {
  const highest = [Infinity, 2, 2, Infinity];
  return rows.flatMap((row, i) => {
    const before = rows[i - 1];
    const what = [
      !before && row[0] !== 0 && 'does not start at 0',
      before && (row[0] ?? 0) <= (before[0] ?? 0) && 'does not start higher than the row before',
      before &&
        row.some((value, column) => column > 0 && value < (before[column] ?? 0)) &&
        'has a lower delay than the row before',
      row.some((value, column) => value > (highest[column] ?? 0)) &&
        'has a delay above what a repeater takes',
    ].filter((words) => typeof words === 'string');
    return what.map((words) => ({
      country,
      at: `settings/timing/${String(i)}`,
      value: row,
      what: words,
    }));
  });
}

/** CTRY-21. */
function checkSources(file: WholeFile): Problem[] {
  return file.sources.flatMap(({ licence, licenceUrl, demands }, i) =>
    licence && licenceUrl !== undefined && demands !== undefined
      ? []
      : [
          {
            country: file.id,
            at: `sources/${String(i)}`,
            value: licence,
            what: 'lacks its licence, a link to that, or what it demands',
          },
        ],
  );
}

/** CTRY-13 and CTRY-14. */
function checkData(file: WholeFile, data: CountryData): Problem[] {
  const problems: Problem[] = [];
  const add = (where: string, value: unknown, what: string): void => {
    problems.push({ country: file.id, at: `data/zones/${where}`, value, what });
  };
  const codes = new Map(
    Object.entries(data.zones).map(([level, zones]) => [
      level,
      new Set(zones.map((zone) => zone.code)),
    ]),
  );
  for (const [level, zones] of Object.entries(data.zones)) {
    if (!file.levels.some(({ id }) => id === level))
      add(level, level, 'is not a level of the file');
    for (const twice of repeated(zones.map((zone) => zone.code))) {
      add(level, twice, 'is a code more than once');
    }
    for (const zone of zones) {
      for (const [group, members] of Object.entries(zone.in ?? {})) {
        for (const member of members) {
          if (!codes.get(group)?.has(member)) {
            add(`${level}/${zone.code}/in/${group}`, member, 'is not a zone');
          }
        }
      }
      for (const [other, km] of Object.entries(zone.beside ?? {})) {
        const back = zones.find((one) => one.code === other)?.beside?.[zone.code];
        if (!codes.get(level)?.has(other)) {
          add(`${level}/${zone.code}/beside`, other, 'is not a zone');
        } else if (back !== km) {
          add(`${level}/${zone.code}/beside`, other, 'is not as far the other way');
        }
      }
      if (isInItself(data, zone)) add(`${level}/${zone.code}/in`, zone.in, 'is in itself');
    }
  }
  for (const level of file.levels) {
    const { id, join = [] } = level;
    if (join.length > 0 && !takesAirports(level) && !data.zones[id]?.length) {
      add(id, [], 'has no zones');
    }
    const needsPoint = join.some(
      (rule) => rule.rule === 'radius' || (rule.rule === 'nearest' && !rule.of),
    );
    const pointless = needsPoint ? (data.zones[id] ?? []).filter(({ point }) => !point) : [];
    for (const zone of pointless) add(`${id}/${zone.code}`, zone.name, 'has no point');
  }
  const home = data.zones[file.place.level] ?? [];
  if (home.length === 0) add(file.place.level, [], 'is the place level and has no areas');
  for (const zone of home.filter(({ area }) => !area)) {
    add(`${file.place.level}/${zone.code}`, zone.name, 'is on the place level and has no area');
  }
  return problems;
}

/** Licences that ask for the same terms, those that may be in one file with them, and the others. */
const SAME_TERMS = ['ODbL 1.0'];
const ASKS_NOTHING = ['CC0 1.0', 'Unlicense', 'WTFPL 2'];
const LICENCES = [
  ...SAME_TERMS,
  ...ASKS_NOTHING,
  'CC BY 4.0',
  'Vilkår for brug af frie geografiske data, 2022-12-01',
];
/** Says what is in the others. */
const RECORD_FILE = /\bdata\.json$/;

/** CTRY-25. */
function checkLicences(country: string, records: DataRecord[], names: string[]): Problem[] {
  const datasets = records.flatMap((record) => record.datasets);
  const problem = (dataset: string, value: unknown, what: string): Problem => ({
    country,
    at: `records/${dataset}`,
    value,
    what,
  });
  const unknown = datasets
    .filter(({ licence }) => !LICENCES.includes(licence.name))
    .map(({ name: dataset, licence }) =>
      problem(dataset, licence.name, 'is not a licence that is known here'),
    );
  const sameTerms = datasets.filter(({ licence }) => SAME_TERMS.includes(licence.name));
  const claimed = datasets.flatMap(({ name: dataset, files = [] }) =>
    files.map((file) => ({ dataset, file })),
  );
  const missing = claimed
    .filter(({ file }) => !names.includes(file))
    .map(({ dataset, file }) => problem(dataset, file, 'is not a file of the country'));
  const unclaimed = names
    .filter((file) => !RECORD_FILE.test(file) && !claimed.some((one) => one.file === file))
    .map((file) => problem('', file, 'is in no dataset'));
  const mixed = sameTerms.flatMap(({ name: dataset, licence, files }) => {
    if (!files) return [problem(dataset, licence.name, 'does not say which files it is in')];
    return datasets
      .filter((other) => ![licence.name, ...ASKS_NOTHING].includes(other.licence.name))
      .flatMap((other) => {
        // One that does not say may be in any file.
        const shared = files.filter((file) => other.files?.includes(file) ?? true);
        return shared.map((file) =>
          problem(dataset, file, `is in one file with ${other.name}, under ${other.licence.name}`),
        );
      });
  });
  return [...unknown, ...missing, ...(sameTerms.length > 0 ? unclaimed : []), ...mixed];
}

/** CTRY-27. */
function checkPlaces(
  file: WholeFile,
  data: CountryData,
  places: ListedPlace[],
  defaults: Defaults,
): Problem[] {
  const alone = { countries: [makeCountry(file, data)], airports: [], defaults };
  return places
    .filter(([, , lon, lat]) => !locate({ lat, lon }, alone))
    .map((value) => ({
      country: file.id,
      at: `places/${value[0]}`,
      value,
      what: 'is not in the country',
    }));
}

function isInItself(data: CountryData, zone: ZoneData): boolean {
  const seen = new Set<ZoneData>();
  const groupsOf = (of: ZoneData): ZoneData[] =>
    Object.entries(of.in ?? {}).flatMap(([id, members]) =>
      (data.zones[id] ?? []).filter((group) => members.includes(group.code)),
    );
  const waiting = groupsOf(zone);
  for (let group = waiting.pop(); group; group = waiting.pop()) {
    if (group === zone) return true;
    if (seen.has(group)) continue;
    seen.add(group);
    waiting.push(...groupsOf(group));
  }
  return false;
}

/** The index: what it must say for ZONE-65 to give the same answer as loading all. */
function checkIndex(
  index: IndexEntry[],
  checked: { file: WholeFile; data: CountryData }[],
  ids: string[],
  defaults: Defaults,
): Problem[] {
  const listed = index.map(({ id }) => id);
  const problem = (country: string, where: string, value: unknown, what: string): Problem => ({
    country,
    at: `index/${where}`,
    value,
    what,
  });
  return [
    ...repeated(listed).map((id) => problem(id, '', id, 'is listed more than once')),
    ...listed.filter((id) => !ids.includes(id)).map((id) => problem(id, '', id, 'has no files')),
    ...ids.filter((id) => !listed.includes(id)).map((id) => problem(id, '', id, 'is not listed')),
    ...checked.flatMap(({ file, data }) => {
      const entry = index.find(({ id }) => id === file.id);
      if (!entry) return [];
      const reach = Math.max(
        kmOf(file.place.gapKm, file, defaults),
        kmOf(file.abroad.km, file, defaults),
      );
      const ground = Object.values(data.zones)
        .flat()
        .flatMap(({ area }) => area ?? []);
      const [west, south, east, north] = makeArea([...data.territory, ...ground]).box;
      const [boxWest, boxSouth, boxEast, boxNorth] = entry.box;
      const fits = boxWest <= west && boxSouth <= south && boxEast >= east && boxNorth >= north;
      return [
        ...(fits ? [] : [problem(file.id, 'box', entry.box, 'does not hold the whole country')]),
        ...(entry.reach === reach
          ? []
          : [problem(file.id, 'reach', entry.reach, `is not ${String(reach)}`)]),
      ];
    }),
  ];
}

/** CTRY-15, CTRY-18 and CTRY-19: names in the whole site. */
function checkNames(
  checked: { file: WholeFile; data: CountryData }[],
  airports: Airport[],
): Problem[] {
  const problems: Problem[] = [];
  const always = checked.flatMap(({ file }) => file.always.map(({ region }) => region));
  const isAlways = new Set(always);
  const given = new Map<string, string>();
  const regions = new Set(always);
  const give = (country: string, region: string, where: string): void => {
    if (!REGION_NAME.test(region)) {
      problems.push({ country, at: where, value: region, what: 'is not a valid region name' });
    }
    const before = given.get(region) ?? (isAlways.has(region) ? 'an always region' : undefined);
    if (before !== undefined && before !== where) {
      problems.push({ country, at: where, value: region, what: `is already ${before}` });
    }
    given.set(region, where);
    regions.add(region);
  };
  for (const twice of repeated(airports.map((airport) => airport.code))) {
    problems.push({
      country: 'airports',
      at: 'code',
      value: twice,
      what: 'is there more than once',
    });
  }
  for (const { file, data } of checked) {
    give(file.id, file.tag, `${file.id}/tag`);
    for (const level of file.levels) {
      const shared = takesAirports(level);
      for (const zone of shared ? airports : (data.zones[level.id] ?? [])) {
        const region = regionName(level, zone.code);
        const where = shared ? 'airports' : `${file.id}/${level.id}`;
        if (region !== null) give(file.id, region, `${where}/${zone.code}`);
      }
    }
  }
  if (airports.every(({ retired }) => retired)) {
    const taking = checked.filter(({ file }) => file.levels.some(takesAirports));
    for (const { file } of taking) {
      problems.push({ country: file.id, at: 'airports', value: [], what: 'has none that is open' });
    }
  }
  const channels = new Map<string, { country: string; target: string }>();
  for (const { file } of checked) {
    const levels = file.levels.map(({ id }) => id);
    for (const twice of repeated(file.always.map(({ region }) => region))) {
      problems.push({
        country: file.id,
        at: 'always',
        value: twice,
        what: 'is there more than once',
      });
    }
    for (const { name: channel, region, firstOf = [], every } of file.channels) {
      for (const named of [...(region ? [region] : []), ...firstOf]) {
        const what = levels.includes(named) ? 'is a level' : 'is not a region';
        if (!regions.has(named) || levels.includes(named)) {
          problems.push({ country: file.id, at: `channels/${channel ?? ''}`, value: named, what });
        }
      }
      if (channel === undefined || every !== undefined) continue;
      // One that depends on the place may be listed by several.
      const target = region === undefined ? 'by place' : String(region);
      const before = channels.get(channel);
      if (before && before.target !== target) {
        const what = `has another region in ${before.country}`;
        problems.push({ country: file.id, at: `channels/${channel}`, value: region, what });
      }
      channels.set(channel, { country: file.id, target });
    }
  }
  return problems;
}

function repeated<T>(values: T[]): T[] {
  return [...new Set(values.filter((value, i) => values.indexOf(value) !== i))];
}
