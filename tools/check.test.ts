import { describe, expect, it } from 'vitest';
import defaults from '../countries/defaults.json';
import dk from '../countries/dk.json';
import fi from '../countries/fi.json';
import no from '../countries/no.json';
import se from '../countries/se.json';
import {
  airports,
  fileNames,
  index,
  moana,
  moanaData,
  moanaPlaces,
  okria,
  okriaData,
  okriaPlaces,
  records,
  square,
} from '../test/invented';
import { checkFile, checkSite, type Files } from './check';

type Json = Record<string, unknown>;

function good(): Files {
  return structuredClone({
    index,
    defaults,
    airports,
    airportRecords: records,
    countries: {
      xa: { file: moana, data: moanaData, places: moanaPlaces, records, names: fileNames },
      xb: {
        file: okria,
        data: okriaData,
        places: okriaPlaces,
        records: structuredClone(records),
        names: [...fileNames],
      },
    },
  });
}

/** The good files, with the value at a path changed; undefined removes it. */
function broken(path: string, value: unknown): Files {
  const files = good();
  const keys = path.split('/');
  const last = keys.pop() ?? '';
  let parent = files as unknown as Json;
  for (const key of keys) parent = parent[key] as Json;
  if (value === undefined) Reflect.deleteProperty(parent, last);
  else parent[last] = value;
  return files;
}

const xa = 'countries/xa/file';
const zones = 'countries/xa/data/zones';

it('finds nothing wrong with good files', () => {
  expect(checkSite(good())).toEqual([]);
});

it.each([
  ['no', no],
  ['se', se],
  ['dk', dk],
  ['fi', fi],
])('finds nothing wrong with the file of %s', (id, file) => {
  expect(checkFile(file, id)).toEqual([]);
});

describe('refuses, and says where and why (CTRY-22),', () => {
  it.each<[string, string, unknown, string, string]>([
    ['CTRY-10, something unknown', `${xa}/extra`, 1, '', 'extra'],
    ['CTRY-10, something missing', `${xa}/radio`, undefined, '', 'radio'],
    ['CTRY-10, another country’s file', `${xa}/id`, 'xc', 'id', 'another country'],
    ['CTRY-02, a text not in English', `${xa}/names`, { fj: 'Moana' }, '/names', "'en'"],
    ['CTRY-04, no frequency', `${xa}/settings/frequency`, undefined, '/settings', 'frequency'],
    ['CTRY-11, place', `${xa}/place/level`, 'x', 'place/level', 'not a level'],
    ['CTRY-11, describe', `${xa}/place/describe/0`, 'x', 'place', 'not a level'],
    ['CTRY-11, one', `${xa}/levels/0/one`, { among: 'x' }, 'levels/one', 'not a level'],
    ['CTRY-11, beside', `${xa}/levels/3/join/1/of`, 'x', 'levels/join', 'not a level'],
    ['CTRY-11, abroad', `${xa}/abroad/levels`, ['x'], 'abroad/levels', 'not a level'],
    ['CTRY-11, naming', `${xa}/naming/place/0/notNamed`, 'x', 'naming', 'not a level'],
    ['CTRY-11, heading', `${xa}/naming/heading/0/from`, 'x', 'naming', 'not a level'],
    [
      'CTRY-11, template',
      `${xa}/naming/template`,
      '{vanua|x} {place}',
      'naming/template',
      'not a level',
    ],
    ['CTRY-11, search', `${xa}/search/levels`, ['x'], 'search/levels', 'not a level'],
    ['CTRY-11, channels', `${xa}/channels/1/every`, 'x', 'channels', 'not a level'],
    ['CTRY-11, a level twice', `${xa}/levels/5/id`, 'tapu', 'levels', 'more than once'],
    ['CTRY-11, a reserved level', `${xa}/levels/5/id`, 'country', 'levels', 'not free'],
    [
      'CTRY-12, a narrower parent',
      `${xa}/levels/0/parent`,
      'vanua',
      'levels/motu/parent',
      'broader',
    ],
    ['CTRY-12, the country’s parent', `${xa}/parent`, 'xp', 'parent', 'not in always'],
    [
      'CTRY-12, an always region before its parent',
      `${xa}/always`,
      [
        { region: 'a', parent: 'b', name: { en: 'A' } },
        { region: 'b', name: { en: 'B' } },
      ],
      'always/a/parent',
      'not before it',
    ],
    [
      'CTRY-13, no such group',
      `${zones}/vanua/0/in`,
      { motu: ['x'] },
      'data/zones/vanua/01/in/motu',
      'not a zone',
    ],
    [
      'CTRY-13, no such level',
      `${zones}/vanua/0/in`,
      { x: ['s'] },
      'data/zones/vanua/01/in/x',
      'not a zone',
    ],
    [
      'CTRY-13, in itself',
      `${zones}/motu/1/in`,
      { motu: ['s'] },
      'data/zones/motu/s/in',
      'in itself',
    ],
    ['CTRY-13, a code twice', `${zones}/vanua/1/code`, '01', 'data/zones/vanua', 'more than once'],
    ['CTRY-13, zones of no level', `${zones}/x`, [], 'data/zones/x', 'not a level'],
    [
      'CTRY-76, beside no zone',
      `${zones}/round/0/beside`,
      { x: 1 },
      'data/zones/round/10/beside',
      'not a zone',
    ],
    ['CTRY-14, no point', `${zones}/koro/0/point`, undefined, 'data/zones/koro/lomo', 'no point'],
    ['ZONE-10, an area and a point', `${zones}/vanua/0/point`, [0, 0], 'data/zones/vanua/0', 'NOT'],
    [
      'ZONE-03, a place level without an area',
      `${zones}/vanua/0/area`,
      undefined,
      'data/zones/vanua/01',
      'no area',
    ],
    ['ZONE-03, an empty place level', `${zones}/vanua`, [], 'data/zones/vanua', 'no areas'],
    ['CTRY-70, a latitude', `${zones}/koro/0/point`, [0, 91], 'data/zones/koro/0/point/1', '<= 90'],
    ['CTRY-70, no territory', 'countries/xa/data/territory', [], 'data/territory', 'fewer than 1'],
    [
      'CTRY-15, a character',
      `${zones}/koro/0/code`,
      'lo mo',
      'xa/koro/lo mo',
      'not a valid region',
    ],
    [
      'CTRY-15, 31 long',
      `${zones}/koro/0/code`,
      'a'.repeat(31),
      `xa/koro/${'a'.repeat(31)}`,
      'not a valid region',
    ],
    [
      'CTRY-15, the same in two levels',
      `${zones}/koro/0/code`,
      'ta',
      'xa/koro/ta',
      'already xa/tapu/ta',
    ],
    [
      'CTRY-15, the same in two countries',
      `${zones}/koro/0/code`,
      'xb',
      'xb/tag',
      'already xa/koro/xb',
    ],
    [
      'CTRY-15, the same as an airport',
      `${zones}/koro/0/code`,
      'xbb',
      'airports/xbb',
      'already xa/koro/xbb',
    ],
    ['CTRY-18, no such region', `${xa}/channels/0/region`, 'x', 'channels/moana', 'not a region'],
    ['CTRY-18, a level', `${xa}/channels/0/region`, 'motu', 'channels/moana', 'is a level'],
    [
      'CTRY-18, first of none',
      `${xa}/channels/0`,
      { name: 'moana', firstOf: ['x', 'xa'] },
      'channels/moana',
      'not a region',
    ],
    ['CTRY-18, a region for a level', `${xa}/channels/2/yourOwn`, 'xa', 'channels', 'not a level'],
    ['CTRY-18, two kinds', `${xa}/channels/0/every`, 'motu', '/channels/0', 'oneOf'],
    [
      'CTRY-18, listed twice',
      `${xa}/channels/2`,
      { name: 'moana', region: 'xa' },
      'channels',
      'more than once',
    ],
    [
      'CTRY-19, two countries',
      'countries/xb/file/channels/0/name',
      'moana',
      'channels/moana',
      'another region in xa',
    ],
    [
      'SET-26, a default region',
      `${xa}/settings/defaultRegion`,
      { value: 'koro', source: 'x' },
      'settings/defaultRegion',
      'marked default',
    ],
    [
      'SET-55, bytes',
      `${xa}/settings/guestPassword`,
      { value: 'ō'.repeat(8), source: 'x' },
      'settings/guestPassword',
      '15 bytes',
    ],
    [
      'SET-04, a control character',
      `${xa}/settings/guestPassword`,
      { value: 'a\nb', source: 'x' },
      'settings/guestPassword',
      'control',
    ],
    [
      'TIME-02, the start',
      `${xa}/settings/timing`,
      { value: [[1, 1, 1, 3]], source: 'x' },
      'settings/timing/0',
      'start at 0',
    ],
    [
      'TIME-02, the order',
      `${xa}/settings/timing`,
      {
        value: [
          [0, 1, 1, 3],
          [0, 1, 1, 3],
        ],
        source: 'x',
      },
      'settings/timing/1',
      'start higher',
    ],
    [
      'TIME-02, a lower delay',
      `${xa}/settings/timing`,
      {
        value: [
          [0, 1, 1, 3],
          [4, 1, 0.9, 3],
        ],
        source: 'x',
      },
      'settings/timing/1',
      'lower delay',
    ],
    [
      'SET-15, a delay',
      `${xa}/settings/timing`,
      { value: [[0, 2.1, 1, 3]], source: 'x' },
      'settings/timing/0',
      'above what',
    ],
    [
      'TIME-58',
      `${xa}/settings/floodAdvertHours`,
      { value: [60, 97], source: 'x' },
      '/settings/floodAdvertHours/value/1',
      '<= 96',
    ],
    [
      'TIME-58, the defaults',
      'defaults/settings/floodAdvertHours',
      [60, 97],
      '/settings/floodAdvertHours/1',
      '<= 96',
    ],
    ['CTRY-21, no licence', `${xa}/sources/0/licence`, null, 'sources/0', 'lacks its licence'],
    ['CTRY-21, no link', `${xa}/sources/0/licenceUrl`, undefined, 'sources/0', 'lacks its licence'],
    ['CTRY-21, no demands', `${xa}/sources/0/demands`, undefined, 'sources/0', 'lacks its licence'],
    [
      'CTRY-27, a place abroad',
      'countries/xa/places/0',
      ['Lomo', 0, 5, 60],
      'places/Lomo',
      'not in the country',
    ],
    ['CTRY-27, a rank', 'countries/xa/places/0/1', 5, 'places/0/1', '<= 4'],
    ['CTRY-27, no name', 'countries/xa/places/0/0', '', 'places/0/0', 'fewer than 1'],
    [
      'CTRY-24, no checksum',
      'countries/xa/records/0/datasets/0/downloads/0/sha256',
      undefined,
      'records/0/datasets/0/downloads/0',
      'sha256',
    ],
    [
      'CTRY-24, no licence',
      'countries/xa/records/0/datasets/0/licence',
      undefined,
      'records/0/datasets/0',
      'licence',
    ],
    ['CTRY-24, no command', 'countries/xa/records/0/command', '', 'records/0/command', 'fewer'],
    ['CTRY-24, no record of the airports', 'airportRecords', [], 'records', 'fewer than 1'],
    ['CTRY-24, nothing', 'countries/xa/records', [], 'records', 'fewer than 1'],
    ['ZONE-65, a box', 'index/0/box', [179.6, -0.2, 180.6, 1], 'index/box', 'whole country'],
    ['ZONE-65, the reach', 'index/0/reach', 25, 'index/reach', 'is not 30'],
    ['ZONE-65, a country without a line', 'index', [index[0]], 'index/', 'not listed'],
    ['ZONE-65, a line without a country', 'index/1/id', 'xc', 'index/', 'no files'],
    ['CTRY-11, show', `${xa}/place/show`, ['x'], 'place', 'not a level'],
    ['CTRY-11, a name of a level', `${xa}/naming/place/0/from`, 'x', 'naming', 'not a level'],
    [
      'CTRY-11, earlier twice',
      `${xa}/levels`,
      moana.levels.map((level, i) => ({ ...level, ...(i < 2 && { earlier: 1 }) })),
      'levels/earlier',
      'more than one level',
    ],
    [
      'ZONE-51, a limit above the highest',
      `${xa}/levels/3/limitMax`,
      1,
      'levels/post/limitMax',
      'above the highest',
    ],
    [
      'ZONE-50, two limits',
      `${xa}/levels/1/join`,
      [
        { rule: 'near', km: 5 },
        { rule: 'radius', km: 5 },
      ],
      'levels/vanua/join',
      'more than one limit',
    ],
    [
      'ZONE-41, airports abroad',
      `${xa}/abroad/levels`,
      ['waqa'],
      'abroad/levels',
      'takes the airports',
    ],
    ['CTRY-13, a level without zones', `${zones}/motu`, [], 'data/zones/motu', 'has no zones'],
    [
      'CTRY-76, beside one way',
      `${zones}/round/0/beside`,
      { '20': 2 },
      'data/zones/round/10/beside',
      'the other way',
    ],
    [
      'CTRY-14, the nearest of its own level',
      `${xa}/levels/4/join`,
      [{ rule: 'nearest' }],
      'data/zones/tapu/ta',
      'no point',
    ],
    ['CTRY-15, an always region', `${zones}/koro/0/code`, 'xp', 'xa/koro/xp', 'an always region'],
    ['CTRY-15, a #', `${zones}/koro/0/code`, '#xb', 'xa/koro/#xb', 'not a valid region'],
    ['CTRY-15, a # in the tag', 'countries/xb/file/tag', '#xb', '/tag', 'pattern'],
    [
      'CTRY-15, an always region twice',
      'countries/xb/file/always',
      [...okria.always, ...okria.always],
      'always',
      'more than once',
    ],
    ['CTRY-18, every twice', `${xa}/channels/2`, { every: 'motu' }, 'channels', 'more than once'],
    [
      'CTRY-19, a region in one and one by place in another',
      'countries/xb/file/channels/0',
      { name: 'talanoa', region: 'xb' },
      'channels/talanoa',
      'another region in xa',
    ],
    ['CTRY-10, the index', 'index/0/box', [1], '/0/box', 'fewer than 4'],
    ['CTRY-26, a country listed twice', 'index/1', index[0], 'index/', 'more than once'],
    [
      'ZONE-61, no open airport',
      'airports',
      airports.filter(({ retired }) => retired),
      'airports',
      'none that is open',
    ],
    [
      'CTRY-10, a setting of the defaults',
      'defaults/settings/unscoped',
      'bogus',
      '/settings/unscoped',
      'allowed',
    ],
    ['CTRY-10, power in the defaults', 'defaults/settings/txPower', 99, '/settings/txPower', '<='],
    [
      'CTRY-10, hops in the defaults',
      'defaults/settings/floodMax',
      'x',
      '/settings/floodMax',
      'integer',
    ],
    [
      'CTRY-10, a row in the defaults',
      'defaults/settings/timing',
      [[0, 1, 1]],
      '/settings/timing/0',
      'fewer than 4',
    ],
    ['CTRY-10, no default', 'defaults/settings/codingRate', undefined, '/settings', 'codingRate'],
    [
      'CTRY-10, a default of none',
      'defaults/settings/codingRate',
      null,
      '/settings/codingRate',
      'must',
    ],
    ['CTRY-10, an unknown default', 'defaults/settings/extra', 1, '/settings', 'extra'],
    ['CTRY-10, no settings', 'defaults/settings', undefined, '', 'settings'],
    ['CTRY-10, a distance', 'defaults/distances/gap', -1, '/distances/gap', '>= 0'],
    ['CTRY-10, a distance missing', 'defaults/distances/gap', undefined, '/distances', 'gap'],
    ['CTRY-10, no highest limit', 'defaults/adjust/maxKm', undefined, '/adjust', 'maxKm'],
    [
      'SET-04, a space at an end',
      `${xa}/settings/guestPassword`,
      { value: 'abc ', source: 'x' },
      'settings/guestPassword',
      'space at an end',
    ],
    [
      'SET-15, the second delay',
      `${xa}/settings/timing`,
      { value: [[0, 1, 2.1, 3]], source: 'x' },
      'settings/timing/0',
      'above what',
    ],
    [
      'SET-15, the third delay',
      `${xa}/settings/timing`,
      { value: [[0, 1, 1, 21]], source: 'x' },
      '/settings/timing/value/0/3',
      '<= 20',
    ],
    [
      'TIME-58, the order',
      `${xa}/settings/floodAdvertHours`,
      { value: [80, 60], source: 'x' },
      'settings/floodAdvertHours',
      'ends before',
    ],
    ['CTRY-21, an empty licence', `${xa}/sources/0/licence`, '', 'sources/0', 'lacks its licence'],
    ['ZONE-60, an airport twice', 'airports/1/code', 'xaa', 'code', 'more than once'],
    ['ZONE-60, an airport without a point', 'airports/0/point', undefined, '/0', 'point'],
  ])('%s', (_, path, value, at, what) => {
    const problems = checkSite(broken(path, value));
    expect(problems).toContainEqual(
      expect.objectContaining({ at, what: expect.stringContaining(what) as string }),
    );
    for (const problem of problems) expect(problem).toHaveProperty('value');
  });
});

describe('data under a licence that asks for the same terms (CTRY-25)', () => {
  const dataset = (name: string, licence: string, files?: string[]) => ({
    ...records[0]?.datasets[0],
    name,
    licence: { name: licence, url: 'https://example.org/' },
    ...(files && { files }),
  });
  const problemsWith = (...datasets: object[]): [string, unknown][] =>
    checkSite(broken('countries/xa/records/0/datasets', datasets)).map(({ at, value }) => [
      at,
      value,
    ]);
  const shared = dataset('Shared', 'ODbL 1.0', ['areas.json', 'places.json']);

  it('is in files of its own, or with what asks for nothing', () => {
    const free = dataset('Free', 'CC0 1.0', ['areas.json', 'zones.json']);
    expect(problemsWith(shared, free)).toEqual([]);
    const asksNothing = dataset('Other', 'WTFPL 2', ['areas.json', 'zones.json']);
    expect(problemsWith(shared, asksNothing)).toEqual([]);
    const other = dataset('Other', 'CC BY 4.0', ['zones.json']);
    expect(problemsWith(shared, other)).toEqual([]);
  });

  it('is refused in one file with another licence, and where the files are not said', () => {
    const other = dataset('Other', 'CC BY 4.0', ['places.json', 'zones.json']);
    expect(problemsWith(shared, other)).toEqual([['records/Shared', 'places.json']]);
    const unsaid = problemsWith(shared, dataset('Other', 'CC BY 4.0'));
    expect(unsaid).toContainEqual(['records/Shared', 'areas.json']);
    expect(unsaid).toContainEqual(['records/Shared', 'places.json']);
    expect(problemsWith(dataset('Shared', 'ODbL 1.0'))).toContainEqual([
      'records/Shared',
      'ODbL 1.0',
    ]);
  });

  it('is refused under a name that is not known, and where a file is not said or not there', () => {
    expect(problemsWith(dataset('Shared', 'ODbL-1.0', ['areas.json']))).toEqual([
      ['records/Shared', 'ODbL-1.0'],
    ]);
    expect(problemsWith(shared)).toEqual([['records/', 'zones.json']]);
    const gone = dataset('Free', 'CC0 1.0', ['zones.json', 'gone.json']);
    expect(problemsWith(shared, gone)).toEqual([['records/Free', 'gone.json']]);
  });
});

it('tells of the data when the records are wrong too', () => {
  const files = broken('countries/xa/records', []);
  const data = files.countries.xa?.data as typeof moanaData;
  data.zones.motu = [];
  const found = checkSite(files).map(({ at }) => at);
  expect(found).toContain('records');
  expect(found).toContain('data/zones/motu');
});

it('finds groups that are in each other', () => {
  const files = broken(`${zones}/motu/0/in`, { post: ['1'] });
  const post = moanaData.zones.post?.map((zone) => ({ ...zone, in: { motu: ['n'] } }));
  const data = { ...(files.countries.xa?.data as typeof moanaData) };
  data.zones = { ...data.zones, ...(post ? { post } : {}) };
  files.countries.xa = { file: moana, data, places: moanaPlaces, records, names: fileNames };
  expect(checkSite(files).map(({ what }) => what)).toContain('is in itself');
});

it('lets countries share an always region, and adds a third country by its files alone', () => {
  const files = good();
  const file = { ...okria, id: 'xc', tag: 'xc', channels: [{ name: 'xc', region: 'xc' }] };
  file.levels = okria.levels.map((level) =>
    level.tag === 'xb-{code}' ? { ...level, tag: 'xc-{code}' } : level,
  );
  const data = { ...okriaData, territory: square(-179.5, 0, -179.1, 0.8) };
  files.countries.xc = { file, data, places: okriaPlaces, records, names: fileNames };
  (files.index as unknown[]).push({ ...index[1], id: 'xc' });
  expect(checkSite(files)).toEqual([]);
});
