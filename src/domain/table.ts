// What a repeater's region table holds, from its answers (chapter 04, "Reading a repeater's regions").
import { bytesOf, hasControl } from './settings';

/** Of a region's name. */
export const NAME_BYTES = 30;

export interface TableRegion {
  name: string;
  /** Null is the top. */
  under: string | null;
  allows: boolean;
  /** Whether it can be named in a line (REG-09). */
  isValid: boolean;
}

export interface Table {
  /** Whether floods without a region are allowed. */
  allows: boolean;
  regions: TableRegion[];
  default: string | null;
  /** There may be regions that the answers do not show (REG-05). */
  mayLack: boolean;
}

/** Null is no answer. */
export type Ask = (command: string) => Promise<string | null>;

/** The most that a repeater answers, in bytes (REG-03). */
const FULL_REPLY = 159;
/** A list this long may leave names out (REG-05). */
const FULL_LIST = 127;

/** The table, or the command that was not answered, or not with what it answers (REG-07). */
export async function readTable(
  ask: Ask,
  /** The regions of the place, and those added by hand. */
  wanted: string[],
): Promise<Table | { unanswered: string }> {
  const read = async <T>(command: string, parse: (reply: string) => T | null): Promise<T> => {
    const reply = await ask(command);
    const found = reply === null ? null : parse(reply);
    if (found === null) throw new Unanswered(command);
    return found;
  };
  const get = async (name: string): Promise<TableRegion | null> =>
    (await read(`region get ${name}`, (reply) => readGet(reply, name))).region;
  try {
    const tree = await read('region', treeOf);
    const regions = await withHome(tree.regions, get);
    let mayLack = false;
    if (tree.isFull) {
      const lists = [
        await read('region list allowed', namesIn),
        await read('region list denied', namesIn),
      ];
      mayLack = lists.some(({ isFull }) => isFull);
      const seen = new Set(regions.map(({ name }) => name));
      const asked = [...lists.flatMap(({ names }) => names), ...(mayLack ? wanted : [])];
      for (const name of new Set(asked.filter((one) => !seen.has(one)))) {
        if (!isValidName(name)) {
          regions.push({ name, under: null, allows: true, isValid: false });
          continue;
        }
        const found = await get(name);
        if (found) regions.push(found);
      }
    }
    const answer = await read('region default', defaultOf);
    return { allows: tree.allows, regions, default: answer.name, mayLack };
  } catch (error) {
    if (error instanceof Unanswered) return { unanswered: error.command };
    throw error;
  }
}

class Unanswered extends Error {
  constructor(readonly command: string) {
    super(`not answered: ${command}`);
  }
}

/** The tree and the lists leave out one `#`; `region get` and `region default` do not (REG-08). */
const withoutHash = (name: string): string => name.replace(/^#/, '');

interface TreeRegion extends TableRegion {
  /** It is followed by `^`, which is the home region's or its own. */
  hasMark: boolean;
}

/** REG-01 to REG-03. Null is no tree. */
export function treeOf(
  reply: string,
): { allows: boolean; regions: TreeRegion[]; isFull: boolean } | null {
  const isFull = bytesOf(reply) >= FULL_REPLY;
  const [first = '', ...rest] = reply.split('\n');
  const top = /^\*\^?( F)?$/.exec(first);
  if (!top) return null;
  // The last is what is after the last line feed: nothing, or a line that is cut.
  if (rest.pop() !== '' && !isFull) return null;
  const regions: TreeRegion[] = [];
  const above: string[] = [];
  for (const line of rest) {
    const match = /^( *)(.*?)(\^)?( F)?$/.exec(line) ?? [];
    // Of a region without a name there is only its flag, after a space of its own.
    const isNameless = match[2] === 'F' && (match[1]?.length ?? 0) === above.length + 2;
    const text = isNameless ? '' : (match[2] ?? '');
    const [mark, flag] = [match[3], isNameless ? ' F' : match[4]];
    const depth = (match[1]?.length ?? 0) - (isNameless ? 1 : 0);
    if (depth === 0 || depth > above.length + 1) return null;
    above.length = depth - 1;
    above.push(text);
    regions.push({
      name: text,
      under: above[depth - 2] ?? null,
      allows: flag !== undefined,
      // A lone `F` may be the flag of a region without a name.
      isValid: isValidName(text) && text !== 'F',
      hasMark: mark !== undefined,
    });
  }
  return { allows: top[1] !== undefined, regions, isFull };
}

/** `no^` in a tree is the home region `no`, or a region of that name: only asking tells. */
async function withHome(
  regions: TreeRegion[],
  get: (name: string) => Promise<TableRegion | null>,
): Promise<TableRegion[]> {
  const names = new Set(regions.filter(({ hasMark }) => !hasMark).map(({ name }) => name));
  const renamed = new Map<string, string>();
  const found: TableRegion[] = [];
  for (const { hasMark, ...region } of regions) {
    const under = region.under === null ? null : (renamed.get(region.under) ?? region.under);
    const isHome =
      hasMark &&
      !names.has(region.name) &&
      isValidName(region.name) &&
      (await get(region.name)) !== null;
    if (hasMark && !isHome) {
      const name = `${region.name}^`;
      renamed.set(region.name, name);
      found.push({ ...region, name, under, isValid: region.isValid && isValidName(name) });
    } else {
      found.push({ ...region, under });
    }
  }
  return found;
}

/** Null is no list. */
export function namesIn(list: string): { names: string[]; isFull: boolean } | null {
  if (list === '' || / /.test(list)) return null;
  const names = list === '-none-' ? [] : list.split(',');
  return {
    names: names.filter((name) => name !== '*' && name !== ''),
    isFull: bytesOf(list) >= FULL_LIST,
  };
}

/** The region, or none: another name or none (REG-04). Null is no answer to this. */
export function readGet(reply: string, asked: string): { region: TableRegion | null } | null {
  if (reply === 'Err - unknown region') return { region: null };
  const [, name, under, flag] = /^ (\S+)(?: \((\S+)\))? (F?)$/.exec(reply) ?? [];
  if (name === undefined) return null;
  if (withoutHash(name) !== asked) return { region: null };
  return {
    region: {
      name: asked,
      under: under === undefined ? null : withoutHash(under),
      allows: flag === 'F',
      isValid: true,
    },
  };
}

/** Null is no answer to this (REG-06). */
export function defaultOf(reply: string): { name: string | null } | null {
  const name = /^ default scope is (\S+)$/.exec(reply)?.[1];
  if (name === undefined) return null;
  return { name: name === '<null>' ? null : withoutHash(name) };
}

/** Whether a region can be named in a line by what was read (REG-09). */
export function isValidName(name: string): boolean {
  const areLetters = [...new TextEncoder().encode(name)].every(
    (byte) =>
      byte === 0x2d ||
      byte === 0x24 ||
      byte === 0x23 ||
      (byte >= 0x30 && byte <= 0x39) ||
      byte >= 0x41,
  );
  const isWhole = name !== '' && bytesOf(name) <= NAME_BYTES;
  // With a `#` in front the firmware would find the one without it.
  const hasHash = name.startsWith('#');
  return isWhole && areLetters && !hasHash && !hasControl(name) && !name.includes('\uFFFD');
}
