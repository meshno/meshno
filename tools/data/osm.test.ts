import { deflateSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { LAND, readShapes, WATER } from './osm-areas.ts';
import { readPlaces } from './osm-places.ts';
import { dayOfOsm, readOsm, type Node, type Relation, type Source, type Way } from './osm.ts';

type Field = [number, number | Buffer | string];

function varint(number: number): number[] {
  return number < 128 ? [number] : [(number % 128) + 128, ...varint(Math.floor(number / 128))];
}
const zigzag = (number: number): number => (number < 0 ? -2 * number - 1 : 2 * number);
const packed = (numbers: number[]): Buffer => Buffer.from(numbers.flatMap(varint));
const steps = (numbers: number[]): Buffer =>
  packed(numbers.map((number, i) => zigzag(number - (numbers[i - 1] ?? 0))));
const message = (...fields: Field[]): Buffer =>
  Buffer.concat(
    fields.flatMap(([field, value]) =>
      typeof value === 'number'
        ? [packed([field * 8, value])]
        : [packed([field * 8 + 2, Buffer.byteLength(value)]), Buffer.from(value)],
    ),
  );

function blob(type: string, body: Buffer): Buffer {
  const header = message([1, type], [3, body.length]);
  return Buffer.concat([Buffer.from([0, 0, 0, header.length]), header, body]);
}
const zlib = (content: Buffer): Buffer => message([3, deflateSync(content)]);

const sourceOf = (...parts: Buffer[]): Source => {
  const all = Buffer.concat(parts);
  return { size: all.length, read: (from, length) => all.subarray(from, from + length) };
};

const texts = ['', 'place', 'town', 'name', 'Höganäs', 'outer', 'type', 'boundary'];
/** As ids are: beyond 32 bits. */
const BIG = 13_000_000_000;
const nodes = message(
  [1, steps([7, BIG, 9])],
  [8, steps([562_000_000, -10, 562_000_001])],
  [9, steps([125_500_000, 125_500_001, -20])],
  [10, packed([0, 1, 2, 3, 4, 0, 0])],
);
const way = message([1, 20], [2, packed([6])], [3, packed([7])], [8, steps([7, BIG, 7])]);
const relation = message([1, 30], [8, packed([5, 0])], [9, steps([20, 7])], [10, packed([1, 0])]);
const block = message(
  [1, message(...texts.map((text): Field => [1, text]))],
  [2, message([2, nodes])],
  [2, message([3, way], [4, relation])],
);
const header = blob(
  'OSMHeader',
  zlib(message([4, 'DenseNodes'], [32, Date.UTC(2026, 10, 24) / 1000])),
);

test.each([
  ['packed', zlib(block)],
  ['not packed', message([1, block])],
])('nodes, ways and relations are read, %s', (_, body) => {
  const found: (Node | Way | Relation)[] = [];
  const add = (item: Node | Way | Relation): void => void found.push(item);
  readOsm(sourceOf(header, blob('OSMData', body)), { node: add, way: add, relation: add });
  expect(found).toEqual([
    { id: 7, lon: 12.55, lat: 56.2, tags: new Map() },
    {
      id: BIG,
      lon: 12.5500001,
      lat: -0.000001,
      tags: new Map([
        ['place', 'town'],
        ['name', 'Höganäs'],
      ]),
    },
    { id: 9, lon: -0.000002, lat: 56.2000001, tags: new Map() },
    { id: 20, tags: new Map([['type', 'boundary']]), nodes: [7, BIG, 7] },
    {
      id: 30,
      tags: new Map(),
      members: [
        { type: 'way', id: 20, role: 'outer' },
        { type: 'node', id: 7, role: '' },
      ],
    },
  ]);
});

test('a node without a position is refused', () => {
  const short = message([1, steps([7, BIG])], [8, steps([562_000_000])], [9, steps([1, 2])]);
  const body = message([1, message([1, ''])], [2, message([2, short])]);
  const read = (): void => {
    readOsm(sourceOf(header, blob('OSMData', message([1, body]))), { node: () => undefined });
  };
  expect(read).toThrow(`node ${String(BIG)} has no position`);
});

test('a file says the day that its data is of', () => {
  const data = blob('OSMData', zlib(block));
  expect(dayOfOsm(sourceOf(header, data))).toBe('2026-11-24');
  expect(() => dayOfOsm(sourceOf(data))).toThrow('when it was made');
});

test.each([1, 40, 200])('a file that is %i bytes short is refused', (bytes) => {
  const whole = Buffer.concat([header, blob('OSMData', zlib(block))]);
  const source = sourceOf(whole.subarray(0, whole.length - bytes));
  expect(() => dayOfOsm(source)).toThrow('cut short');
  expect(() => {
    readOsm(source, {});
  }).toThrow('cut short');
});

const none = message([1, '']);
test.each([
  ['another packing', message([4, 'lzma']), 'packed in a way'],
  ['another granularity', zlib(message([1, none], [17, 1000])), 'positions'],
  ['an offset', zlib(message([1, none], [19, 5])), 'positions'],
  ['a node that is not dense', zlib(message([1, none], [2, message([1, none])])), 'not dense'],
  ['a number cut short', Buffer.from([8, 200]), 'number is cut short'],
  ['a field cut short', Buffer.from([10, 9, 1]), 'field is cut short'],
])('%s is refused', (_, body, words) => {
  expect(() => {
    readOsm(sourceOf(blob('OSMData', body)), {});
  }).toThrow(words);
});

/** A file of these, with a text for each key, value and role. */
function fileOf(
  points: Record<number, [number, number, Record<string, string>?]>,
  ways: { id: number; nodes: number[]; tags?: Record<string, string> }[] = [],
  relations: { id: number; members: [number, string][]; tags: Record<string, string> }[] = [],
): Source {
  const words = [''];
  const numberOf = (word: string): number =>
    words.includes(word) ? words.indexOf(word) : words.push(word) - 1;
  const keys = (tags: Record<string, string> = {}): Field[] => [
    [2, packed(Object.keys(tags).map(numberOf))],
    [3, packed(Object.values(tags).map(numberOf))],
  ];
  const list = Object.entries(points).map(([id, [lon, lat, tags]]) => ({
    id: Number(id),
    lon: Math.round(lon * 1e7),
    lat: Math.round(lat * 1e7),
    tags: tags ?? {},
  }));
  const dense = message(
    [1, steps(list.map(({ id }) => id))],
    [8, steps(list.map(({ lat }) => lat))],
    [9, steps(list.map(({ lon }) => lon))],
    [10, packed(list.flatMap(({ tags }) => [...Object.entries(tags).flat().map(numberOf), 0]))],
  );
  const groups: Field[] = [
    [2, dense],
    ...ways.map(({ id, nodes: ids, tags }): Field => [
      3,
      message([1, id], ...keys(tags), [8, steps(ids)]),
    ]),
    ...relations.map(({ id, members, tags }): Field => [
      4,
      message(
        [1, id],
        ...keys(tags),
        [8, packed(members.map(([, role]) => numberOf(role)))],
        [9, steps(members.map(([member]) => member))],
        [10, packed(members.map(() => 1))],
      ),
    ]),
  ];
  const strings = message(...words.map((word): Field => [1, word]));
  return sourceOf(blob('OSMData', zlib(message([1, strings], [2, message(...groups)]))));
}

describe('areas', () => {
  // A square of two ways, one of them the wrong way round, with a hole that touches its corner.
  const corners: Record<number, [number, number]> = {
    1: [0, 0],
    2: [0.01, 0],
    3: [0.01, 0.01],
    4: [0, 0.01],
    5: [0.005, 0.002],
    6: [0.005, 0.005],
  };
  const ways = [
    { id: 11, nodes: [1, 2, 3] },
    { id: 12, nodes: [1, 4, 3] },
    { id: 13, nodes: [1, 5, 6, 1] },
    { id: 14, nodes: [2, 6], tags: { natural: 'coastline' } },
  ];
  const members: [number, string][] = [
    [11, 'outer'],
    [12, 'outer'],
    [13, 'inner'],
  ];
  const shapesOf = (file: Source): ReturnType<typeof readShapes> =>
    readShapes(file, (tags) => tags.has('wanted'));
  const relations = (list: [number, string][]) => [
    { id: 21, members: list, tags: { wanted: 'yes', name: 'A' } },
    { id: 22, members: [[99, 'outer']] as [number, string][], tags: { name: 'B' } },
  ];

  test('are the rings of their ways, and the coast has land to its left', () => {
    const { areas, coast } = shapesOf(fileOf(corners, ways, relations(members)));
    expect(areas.map(({ shape }) => shape)).toEqual([
      [
        [
          [
            [0, 0],
            [1000, 0],
            [1000, 1000],
            [0, 1000],
          ],
          [
            [0, 0],
            [500, 200],
            [500, 500],
          ],
        ],
      ],
    ]);
    expect(coast).toEqual([{ a: [500, 500], b: [1000, 0], left: WATER, right: LAND }]);
  });

  test.each<[string, [number, string][], string]>([
    ['a way that is missing', [...members, [15, 'outer']], 'way 15 is missing'],
    ['a ring that is open', [[11, 'outer']], 'is open at node 1'],
    ['a way of no role', [...members, [14, '']], 'neither outer nor inner'],
    ['no outer ring', [[13, 'inner']], 'no outer ring'],
  ])('%s is refused', (_, list, words) => {
    expect(() => shapesOf(fileOf(corners, ways, relations(list)))).toThrow(words);
  });

  test('a node that is missing is refused', () => {
    const others = Object.fromEntries(Object.entries(corners).filter(([id]) => id !== '4'));
    expect(() => shapesOf(fileOf(others, ways, relations(members)))).toThrow('node 4 is missing');
  });
});

test('places are those of a kind, with a name, in an area', () => {
  const file = fileOf({
    1: [20.22, 67.85, { place: 'town', name: 'Kiruna ', 'name:se': 'Giron', 'name:ru': 'Кируна' }],
    2: [20.3, 67.8, { place: 'hamlet', name: 'Liten' }],
    3: [20.4, 67.8, { place: 'suburb' }],
    4: [30, 67.8, { place: 'city', name: 'Utland' }],
    5: [20.123456, 67.8, { place: 'quarter', name: 'Luossavaara', 'name:se': 'Luossavaara' }],
  });
  expect(readPlaces(file, ['sv', 'se'], ([x]) => (x < 2_900_000 ? '2584' : ''))).toEqual([
    { names: ['Kiruna', 'Giron'], rank: 1, point: [20.22, 67.85], kommuner: ['2584'] },
    { names: ['Luossavaara'], rank: 3, point: [20.12346, 67.8], kommuner: ['2584'] },
  ]);
});
