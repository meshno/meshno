// Reads OpenStreetMap's files (.osm.pbf), as a stream, since they are too large to hold. Of the
// format only what is needed is here: https://wiki.openstreetmap.org/wiki/PBF_Format
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { push } from './grid.ts';

export type Tags = ReadonlyMap<string, string>;

export interface Node {
  id: number;
  lon: number;
  lat: number;
  tags: Tags;
}

export interface Way {
  id: number;
  tags: Tags;
  /** The ids of its nodes. */
  nodes: number[];
}

export interface Member {
  type: 'node' | 'way' | 'relation';
  id: number;
  role: string;
}

export interface Relation {
  id: number;
  tags: Tags;
  members: Member[];
}

/** What is not asked for is not decoded. */
export interface Visitor {
  node?: (node: Node) => void;
  way?: (way: Way) => void;
  relation?: (relation: Relation) => void;
}

/** A file, or what a test has in its place. */
export interface Source {
  size: number;
  read: (from: number, length: number) => Buffer;
}

export function readOsm(source: Source, visitor: Visitor): void {
  for (const { type, content } of blobsIn(source)) {
    if (type === 'OSMData') readBlock(content(), visitor);
  }
}

/** The day that the data is of. Stops if the file was cut short. */
export function dayOfOsm(source: Source): string {
  let seconds = 0;
  for (const { type, content } of blobsIn(source)) {
    if (type === 'OSMHeader') seconds = varintOf(fieldsOf(content()).get(32)?.[0]);
  }
  if (seconds === 0) throw new Error('the file does not say when it was made');
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

export function withFile<T>(path: string, use: (source: Source) => T): T {
  const { size } = statSync(path);
  const file = openSync(path, 'r');
  try {
    const read = (from: number, length: number): Buffer => {
      const bytes = Buffer.alloc(length);
      if (readSync(file, bytes, 0, length, from) !== length)
        throw new Error('the file is cut short');
      return bytes;
    };
    return use({ size, read });
  } finally {
    closeSync(file);
  }
}

/** A file is a list of blobs, each with its header. */
function* blobsIn({ size, read }: Source): Generator<{ type: string; content: () => Buffer }> {
  const take = (from: number, length: number): Buffer => {
    if (from + length > size) throw new Error('the file is cut short');
    return read(from, length);
  };
  for (let at = 0; at < size;) {
    const length = take(at, 4).readUInt32BE();
    const header = fieldsOf(take(at + 4, length));
    const from = at + 4 + length;
    at = from + varintOf(header.get(3)?.[0]);
    if (at > size) throw new Error('the file is cut short');
    const blobLength = at - from;
    yield {
      type: bytesOf(header.get(1)?.[0]).toString(),
      content: () => unpack(take(from, blobLength)),
    };
  }
}

function unpack(blob: Buffer): Buffer {
  const fields = fieldsOf(blob);
  const [raw] = fields.get(1) ?? [];
  const [zlib] = fields.get(3) ?? [];
  if (raw !== undefined) return bytesOf(raw);
  if (zlib !== undefined) return inflateSync(bytesOf(zlib));
  throw new Error('a blob is packed in a way that is not read here');
}

function readBlock(bytes: Buffer, visitor: Visitor): void {
  const fields = fieldsOf(bytes);
  const texts = (fieldsOf(bytesOf(fields.get(1)?.[0])).get(1) ?? []).map((text) =>
    bytesOf(text).toString(),
  );
  // 100, if it does not say, in 1e-9 degrees. None of the files in use has another granularity, or an offset.
  const [granularity, ...offsets] = [17, 19, 20].map((field) => fields.get(field)?.[0] ?? 0);
  if (![0, 100].includes(varintOf(granularity)) || offsets.some((offset) => offset !== 0)) {
    throw new Error('positions are written in a way that is not read here');
  }
  for (const group of fields.get(2) ?? []) {
    for (const [field, value] of eachField(bytesOf(group))) {
      const part = bytesOf(value);
      if (field === 1) throw new Error('nodes that are not dense are not read here');
      if (field === 2 && visitor.node) readNodes(part, texts, visitor.node);
      if (field === 3) visitor.way?.(wayOf(part, texts));
      if (field === 4) visitor.relation?.(relationOf(part, texts));
    }
  }
}

const NO_TAGS: Tags = new Map();
const POSITION_UNITS = 1e7;

/** Each number is how much more it is than the one before. Tags end with a 0 for each node. */
function readNodes(part: Buffer, texts: string[], visit: (node: Node) => void): void {
  const fields = fieldsOf(part);
  const ids = varintsOf(fields.get(1)?.[0]);
  const lats = varintsOf(fields.get(8)?.[0]);
  const lons = varintsOf(fields.get(9)?.[0]);
  const words = varintsOf(fields.get(10)?.[0]);
  let [id, lat, lon, word] = [0, 0, 0, 0];
  ids.forEach((step, i) => {
    id += signed(step);
    lat += signed(lats[i] ?? NaN);
    lon += signed(lons[i] ?? NaN);
    if (Number.isNaN(lat + lon)) throw new Error(`node ${String(id)} has no position`);
    let tags = NO_TAGS;
    if (words[word]) {
      const found = new Map<string, string>();
      for (; words[word]; word += 2) {
        found.set(texts[words[word] ?? 0] ?? '', texts[words[word + 1] ?? 0] ?? '');
      }
      tags = found;
    }
    word++;
    visit({ id, lon: lon / POSITION_UNITS, lat: lat / POSITION_UNITS, tags });
  });
}

function wayOf(part: Buffer, texts: string[]): Way {
  const fields = fieldsOf(part);
  return { ...idAndTags(fields, texts), nodes: summed(varintsOf(fields.get(8)?.[0])) };
}

const MEMBER_TYPES = ['node', 'way', 'relation'] as const;

function relationOf(part: Buffer, texts: string[]): Relation {
  const fields = fieldsOf(part);
  const roles = varintsOf(fields.get(8)?.[0]);
  const types = varintsOf(fields.get(10)?.[0]);
  const members = summed(varintsOf(fields.get(9)?.[0])).map((id, i) => {
    const type = MEMBER_TYPES[types[i] ?? NaN];
    if (!type) throw new Error(`a member of an unknown type: ${String(id)}`);
    return { type, id, role: texts[roles[i] ?? 0] ?? '' };
  });
  return { ...idAndTags(fields, texts), members };
}

function idAndTags(fields: Fields, texts: string[]): { id: number; tags: Tags } {
  const values = varintsOf(fields.get(3)?.[0]);
  const tags = varintsOf(fields.get(2)?.[0]).map((key, i): [string, string] => [
    texts[key] ?? '',
    texts[values[i] ?? 0] ?? '',
  ]);
  return { id: varintOf(fields.get(1)?.[0]), tags: new Map(tags) };
}

function summed(steps: number[]): number[] {
  let sum = 0;
  return steps.map((step) => (sum += signed(step)));
}

// Protocol Buffers: a message is a list of fields, each with a number and a value, which is a whole
// number or bytes.

type Value = number | Buffer;
type Fields = Map<number, Value[]>;

function fieldsOf(message: Buffer): Fields {
  const fields: Fields = new Map();
  for (const [field, value] of eachField(message)) push(fields, field, value);
  return fields;
}

function* eachField(message: Buffer): Generator<[field: number, value: Value]> {
  const reader = new Reader(message);
  while (reader.more) {
    const key = reader.varint();
    const type = key & 7;
    if (type === 0) yield [key >>> 3, reader.varint()];
    else if (type === 2) yield [key >>> 3, reader.bytes(reader.varint())];
    else throw new Error(`a field of type ${String(type)} is not read here`);
  }
}

function varintsOf(packed: Value = Buffer.alloc(0)): number[] {
  const reader = new Reader(bytesOf(packed));
  const numbers: number[] = [];
  while (reader.more) numbers.push(reader.varint());
  return numbers;
}

/** A field that is not there is 0. */
function varintOf(value: Value = 0): number {
  if (typeof value !== 'number') throw new Error('bytes where a number should be');
  return value;
}

function bytesOf(value: Value | undefined): Buffer {
  if (!Buffer.isBuffer(value)) throw new Error('no bytes where they should be');
  return value;
}

/** 0, -1, 1, -2, 2 and so on are written as 0, 1, 2, 3, 4. */
const signed = (n: number): number => (n % 2 === 0 ? n / 2 : -(n + 1) / 2);

class Reader {
  #at = 0;
  readonly #message: Buffer;

  constructor(message: Buffer) {
    this.#message = message;
  }

  get more(): boolean {
    return this.#at < this.#message.length;
  }

  /** Seven bits in each byte, the lowest first. Ids are beyond 32 bits, and below 53. */
  varint(): number {
    let number = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = this.#message[this.#at++];
      if (byte === undefined) throw new Error('a number is cut short');
      number += (byte & 127) * scale;
      if (byte < 128) return number;
    }
  }

  bytes(length: number): Buffer {
    if (this.#at + length > this.#message.length) throw new Error('a field is cut short');
    this.#at += length;
    return this.#message.subarray(this.#at - length, this.#at);
  }
}
