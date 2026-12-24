import { describe, expect, it } from 'vitest';
import { SimulatedTable } from '../../test/firmware';
import { readFiles, siteOf } from '../../tools/site';
import type { Place } from './geo';
import {
  afterSave,
  customProblem,
  defLines,
  planRegions,
  sortRegions,
  widerLimits,
  widerNames,
  type Line,
  type Wish,
} from './plan';
import { knownRegions, locate, regionsAt, type Region } from './regions';
import {
  defaultOf,
  isValidName,
  namesIn,
  readGet,
  readTable,
  treeOf,
  type Table,
  type TableRegion,
} from './table';

const site = siteOf(readFiles());
const known = knownRegions(site);
const wanted = (lat: number, lon: number): Region[] => regionsAt({ lat, lon }, site) ?? [];
const wider = ({ lat, lon }: Place): Set<string> =>
  widerNames(regionsAt({ lat, lon }, site, widerLimits(site)) ?? []);
const wish = (regions: Wish['wanted'], change: Partial<Wish> = {}): Wish => ({
  wanted: regions,
  custom: [],
  allows: true,
  default: undefined,
  ...change,
});
const region = (name: string, under: string | null = null, allows = true): TableRegion => ({
  name,
  under,
  allows,
  isValid: true,
});
const table = (regions: TableRegion[], change: Partial<Table> = {}): Table => ({
  allows: true,
  regions,
  default: null,
  mayLack: false,
  ...change,
});

async function read(simulated: SimulatedTable, names: string[] = []): Promise<Table> {
  const read = await readTable((line) => Promise.resolve(simulated.command(line)), names);
  if ('unanswered' in read) throw new Error(read.unanswered);
  return read;
}

function linesOf(...args: Parameters<typeof planRegions>): string[] {
  const plan = planRegions(...args);
  if ('tooMany' in plan) throw new Error('too many');
  return [...plan.before, ...plan.after];
}

const bryggen = { lat: 60.3975, lon: 5.3245 };
const oslo = { lat: 59.9139, lon: 10.7522 };

describe('the plan', () => {
  it('for a repeater not read is for one without regions (CMD-04)', () => {
    expect(
      linesOf(null, wish(wanted(bryggen.lat, bryggen.lon), { default: 'no' }), new Set()),
    ).toEqual([
      'region allowf *',
      'region def europe eu|europe no no-vest|no no-46 no-4601|no-46 no-4627|no no-bergen|no bgo',
      'region default no',
      'region save',
    ]);
  });

  it('of the example in chapter 04, and then of nothing', async () => {
    const simulated = new SimulatedTable();
    const there = wish(wanted(bryggen.lat, bryggen.lon), { default: 'no-vest' });
    for (const line of linesOf(null, there, new Set())) simulated.command(line);
    simulated.command('region put my-club no-bergen');
    simulated.command('region denyf my-club');
    const here = wish(wanted(oslo.lat, oslo.lon), { default: 'no' });
    const now = await read(simulated);
    const { removable, staying } = sortRegions(now, here, known, wider(oslo));
    expect(removable.map(({ region, ticked }) => [region.name, ticked])).toEqual([
      ['no-vest', true],
      ['no-46', true],
      ['no-4601', true],
      ['no-4627', true],
      ['no-bergen', true],
      ['bgo', true],
    ]);
    expect(staying).toEqual(['my-club']);
    const ticked = new Set(removable.map(({ region }) => region.name));
    const lines = linesOf(now, here, ticked);
    expect(lines).toEqual([
      'region def europe eu|europe no no-ost|no no-03|no no-32|no no-33|no-03 no-0301|no no-oslo|no osl',
      'region put my-club',
      'region denyf my-club',
      // The firmware removes no region that has one under it (RegionMap.cpp:263-266).
      'region remove no-4601',
      'region remove no-4627',
      'region remove no-vest',
      'region remove no-46',
      'region remove no-bergen',
      'region remove bgo',
      'region default no',
      'region save',
    ]);
    for (const line of lines) expect(simulated.command(line)).not.toMatch(/^Err/);
    expect(linesOf(await read(simulated), here, ticked)).toEqual([]);
  });

  it.each<[string, Place, Place, string[], string[]]>([
    [
      'Bergen to Voss',
      bryggen,
      { lat: 60.628, lon: 6.415 },
      ['bgo'],
      ['no-4601', 'no-4627', 'no-bergen'],
    ],
    [
      'Drammen to Oslo',
      { lat: 59.744, lon: 10.2045 },
      oslo,
      ['trf'],
      ['no-39', 'no-3301', 'no-3312', 'no-drammen'],
    ],
    [
      'Malmö to Copenhagen',
      { lat: 55.605, lon: 13.0038 },
      { lat: 55.6761, lon: 12.5683 },
      ['se-malmo', 'se-lund'],
      ['se1280', 'se1231', 'se1262'],
    ],
    [
      'Odense to Copenhagen',
      { lat: 55.4, lon: 10.39 },
      { lat: 55.6761, lon: 12.5683 },
      ['dk-fyn-odense', 'dk-fyn', 'dk5', 'dk50', 'dk52', 'dk53', 'dk54', 'dk500', 'dk5000', 'ode'],
      [],
    ],
  ])('offers, from %s (REG-12, REG-19)', (_, from, to, ticked, not) => {
    const regions = wanted(from.lat, from.lon).map(({ name, under }) => region(name, under));
    const { removable } = sortRegions(
      table(regions),
      wish(wanted(to.lat, to.lon)),
      known,
      wider(to),
    );
    const names = (is: boolean): string[] =>
      removable.filter((one) => one.ticked === is).map(({ region }) => region.name);
    expect(names(true).sort()).toEqual([...ticked].sort());
    expect(names(false).sort()).toEqual([...not].sort());
  });

  it('is nothing for a repeater that is right, whatever its tree (REG-26, REG-27)', () => {
    const regions = wanted(bryggen.lat, bryggen.lon);
    const flat = table(
      regions.map(({ name }) => region(name)),
      { default: 'no' },
    );
    expect(linesOf(flat, wish(regions, { default: 'no' }), new Set())).toEqual([]);
    expect(linesOf(flat, wish(regions), new Set())).toEqual([]);
  });

  it('sets what messages without a region may do, only where it differs (REG-20)', () => {
    const regions = wanted(bryggen.lat, bryggen.lon);
    const right = table(regions.map(({ name, under }) => region(name, under)));
    expect(linesOf(right, wish(regions, { allows: false }), new Set())).toEqual([
      'region denyf *',
      'region save',
    ]);
    const denies = { ...right, allows: false };
    expect(linesOf(denies, wish(regions), new Set())).toEqual(['region allowf *', 'region save']);
  });

  it('sets the default, or none, only where it differs (REG-25)', () => {
    const regions = wanted(bryggen.lat, bryggen.lon);
    const right = table(
      regions.map(({ name, under }) => region(name, under)),
      { default: 'no' },
    );
    const only = (to: string | null): string[] =>
      linesOf(right, wish(regions, { default: to }), new Set());
    expect(only(null)).toEqual(['region default <null>', 'region save']);
    expect(only('no-46')).toEqual(['region default no-46', 'region save']);
  });

  it('allows a wanted region that denies floods, and one added by hand (REG-21)', () => {
    const regions = wanted(bryggen.lat, bryggen.lon);
    const denying = table([
      ...regions.map(({ name, under }) => region(name, under, name !== 'no')),
      region('club', null, false),
    ]);
    expect(linesOf(denying, wish(regions, { custom: ['club', 'new'] }), new Set())).toEqual([
      'region def europe eu|europe no no-vest|no no-46 no-4601|no-46 no-4627|no no-bergen|no bgo',
      'region put club',
      'region put new',
      'region save',
    ]);
  });

  it('moves a wanted region that sits under one to be removed (REG-21)', () => {
    const regions = [
      { name: 'eu', under: null },
      { name: 'no', under: 'eu' },
    ];
    const now = table([region('eu'), region('no-vest', 'eu'), region('no', 'no-vest')]);
    expect(linesOf(now, wish(regions), new Set(['no-vest']))).toEqual([
      'region def eu no',
      'region remove no-vest',
      'region save',
    ]);
  });

  it('does not remove the default, unless it sets another (REG-32)', () => {
    const regions = wanted(oslo.lat, oslo.lon);
    const now = table(
      [...regions.map(({ name, under }) => region(name, under)), region('no-vest', 'no')],
      { default: 'no-vest' },
    );
    const plain = wish(regions);
    const [offered] = sortRegions(now, plain, known, new Set()).removable;
    expect(offered).toMatchObject({ ticked: false, isDefault: true });
    expect(linesOf(now, plain, new Set(['no-vest']))).toEqual([]);
    const other = wish(regions, { default: 'no' });
    expect(linesOf(now, other, new Set(['no-vest']))).toEqual([
      'region remove no-vest',
      'region default no',
      'region save',
    ]);
  });

  it('does not touch a region that is not wanted and not ticked, nor one that is wanted', () => {
    const regions = wanted(oslo.lat, oslo.lon);
    const now = table([
      ...regions.map(({ name, under }) => region(name, under)),
      region('no-vest'),
    ]);
    expect(linesOf(now, wish(regions), new Set())).toEqual([]);
    expect(linesOf(now, wish(regions), new Set(['no']))).toEqual([]);
  });

  it('refuses more than 32 and says which (REG-18)', () => {
    const regions = wanted(oslo.lat, oslo.lon);
    const own = Array.from({ length: 32 - regions.length + 1 }, (_, i) =>
      region(`own${String(i)}`),
    );
    const plan = planRegions(table(own), wish(regions), new Set());
    expect('tooMany' in plan && plan.tooMany).toHaveLength(33);
    expect(planRegions(table(own.slice(1)), wish(regions), new Set())).not.toHaveProperty(
      'tooMany',
    );
  });

  it('removes first where there is no room for both, and frees the wanted ones (REG-24)', () => {
    const regions = wanted(oslo.lat, oslo.lon);
    const old = Array.from({ length: 31 }, (_, i) => region(`no-9${String(i)}`));
    const full = table([...old, region('no', 'no-90')]);
    const lines = linesOf(full, wish(regions), new Set(old.map(({ name }) => name)));
    expect(lines[0]).toBe('region put no');
    expect(lines[1]).toBe('region remove no-90');
    expect(lines.at(-2)).toMatch(/^region def /);
  });

  it('neither offers nor removes one added by hand, nor frees it twice (REG-11, REG-22)', () => {
    const regions = wanted(oslo.lat, oslo.lon);
    const right = regions.map(({ name, under }) => region(name, under));
    const now = table([
      ...right,
      region('no-vest', 'no'),
      region('club', 'no-vest'),
      region('deny', 'no-vest', false),
      region('stay', 'no-vest', false),
    ]);
    const mine = wish(regions, { custom: ['club', 'deny'] });
    expect(
      sortRegions(now, mine, known, new Set()).removable.map((one) => one.region.name),
    ).toEqual(['no-vest']);
    expect(linesOf(now, mine, new Set(['no-vest', 'club']))).toEqual([
      'region put deny',
      'region put club',
      'region put stay',
      'region denyf stay',
      'region remove no-vest',
      'region save',
    ]);
  });

  it('does not offer one added by hand, though it is ours', () => {
    const now = table([region('no-11')]);
    expect(sortRegions(now, wish([], { custom: ['no-11'] }), known, new Set()).removable).toEqual(
      [],
    );
    expect(sortRegions(now, wish([]), known, new Set()).removable).toHaveLength(1);
  });

  it('never removes the default that it sets to what it is (REG-32)', () => {
    const now = table([region('no-vest')], { default: 'no-vest' });
    const same = wish([], { default: 'no-vest' });
    expect(linesOf(now, same, new Set(['no-vest']))).toEqual([]);
    expect(sortRegions(now, same, known, new Set()).removable).toMatchObject([
      { isDefault: true, ticked: false },
    ]);
  });

  it('never keeps an airport for wider limits (REG-19)', () => {
    expect(wider(bryggen).has('bgo')).toBe(false);
    expect(wider(bryggen).has('no-4627')).toBe(true);
    const limits = widerLimits(site);
    expect(limits.border).toBe(100);
    expect(limits.levels?.dk?.postnr2).toBe(25); // Its own highest.
    expect(limits.levels?.no?.kommune).toBe(100);
  });

  it('is made where a table has a ring', () => {
    const now = table([region('no-vest', 'no-46'), region('no-46', 'no-vest')]);
    expect(
      linesOf(now, wish([]), new Set(['no-vest', 'no-46'])).filter((line) =>
        line.startsWith('region remove'),
      ),
    ).toHaveLength(2);
  });

  it('names no region that the firmware would not take (REG-09)', () => {
    const odd = { ...region('a b', 'no-vest'), isValid: false };
    const now = table([region('no-vest'), odd]);
    const { removable, staying } = sortRegions(now, wish([]), known, new Set());
    expect(removable).toEqual([]);
    expect(staying).toEqual(['no-vest', 'a b']);
    expect(linesOf(now, wish([]), new Set(['no-vest', 'a b']))).toEqual([]);
  });
});

it('has no region put under one that is under it, at 1.15 (REG-33)', () => {
  const regions = [
    { name: 'a', under: null },
    { name: 'b', under: 'a' },
    { name: 'c', under: 'b' },
  ];
  // The other way around, with the one to be changed at the top.
  const simulated = new SimulatedTable({ hasDef: false });
  for (const line of ['c', 'b c', 'a b']) simulated.command(`region put ${line}`);
  simulated.command('region denyf c');
  const now = table([region('c', null, false), region('b', 'c'), region('a', 'b')]);
  const lines = linesOf(now, wish(regions), new Set(), { bytes: 100, hasDef: false });
  expect(lines).toEqual(['region put a', 'region put b a', 'region put c b', 'region save']);
  for (const line of lines) expect(simulated.command(line)).not.toMatch(/^Err/);
  for (const { name, under } of regions) expect(simulated.parentName(name)).toBe(under);
});

describe('region def (REG-30, REG-31)', () => {
  const regions = wanted(55.6761, 12.5683);

  it('is as many lines as it takes, each from the top, and makes the tree', () => {
    for (const bytes of [40, 60, 90, 158]) {
      const simulated = new SimulatedTable();
      const lines = defLines(regions, bytes);
      for (const line of lines) {
        expect(Buffer.byteLength(line)).toBeLessThanOrEqual(bytes);
        expect(simulated.command(line)).not.toMatch(/^Err/);
      }
      for (const { name, under } of regions) {
        expect([name, simulated.find(name)?.denies, simulated.parentName(name)]).toEqual([
          name,
          false,
          under,
        ]);
      }
    }
    expect(defLines([], 158)).toEqual([]);
  });
});

describe('names added by hand (REG-17)', () => {
  it.each<[string, ReturnType<typeof customProblem>]>([
    ['my-club', null],
    ['Ærø_2', null],
    ['x'.repeat(30), null],
    ['x'.repeat(31), 'form'],
    ['ø'.repeat(16), 'form'],
    ['', 'form'],
    ['a b', 'form'],
    ['a#b', 'form'],
    ['a|b', 'form'],
    ['Club', 'there'],
    ['no-46', 'ours'],
  ])('%s', (name, problem) => {
    expect(customProblem(name, ['CLUB'], known)).toBe(problem);
  });
});

describe('reading', () => {
  const shown = (reply: string) =>
    treeOf(reply)?.regions.map(({ name, under, allows }) => [name, under, allows]);
  const ask =
    (simulated: SimulatedTable, asked: string[] = []) =>
    (line: string) => {
      asked.push(line);
      return Promise.resolve(simulated.command(line));
    };
  const withNames = (names: string[]): SimulatedTable => {
    const simulated = new SimulatedTable();
    for (const name of names) simulated.command(`region put ${name}`);
    return simulated;
  };

  it('a tree (REG-01)', () => {
    expect(shown('*^ F\n eu F\n  no\n   no-46 F\n club F\n')).toEqual([
      ['eu', null, true],
      ['no', 'eu', false],
      ['no-46', 'no', true],
      ['club', null, true],
    ]);
    expect(treeOf('*\n')).toMatchObject({ allows: false, regions: [] });
    expect(treeOf('* F\n')).toMatchObject({ allows: true, isFull: false });
  });

  it.each([
    '',
    'OK',
    'Unknown command',
    'Err - ??',
    ' eu F\n',
    '* F\n eu F',
    '* F\nOK\n',
    '* F\n   deep F\n',
  ])('is refused where %j is the answer (REG-07)', (reply) => {
    expect(treeOf(reply)).toBeNull();
  });

  it('a tree that is cut loses its last line, unless it ends there (REG-03)', () => {
    const full = `* F\n ${'a'.repeat(30)} F\n`;
    const tail = (bytes: number): string => ` ${'b'.repeat(bytes - 1)}`;
    const cut = full + tail(159 - full.length);
    expect(Buffer.byteLength(cut)).toBe(159);
    expect(treeOf(cut)).toMatchObject({ isFull: true });
    expect(shown(cut)).toHaveLength(1);
    const exact = `${full}${tail(156 - full.length)} F\n`;
    expect(exact).toHaveLength(159);
    expect(shown(exact)).toHaveLength(2);
    // Inside the spaces before a name, and inside a letter.
    const spaces = `${full}${tail(150 - full.length)} F\n  `;
    expect(shown(`${spaces}${' '.repeat(159 - spaces.length)}`)).toHaveLength(2);
    const letters = Buffer.concat([Buffer.from(`${full} ${'ø'.repeat(60)}`)]).subarray(0, 159);
    expect(shown(letters.toString())).toHaveLength(1);
    // As bytes, not letters.
    const wide = `* F\n ${'ø'.repeat(15)} F\n ${'å'.repeat(15)} F\n ${'æ'.repeat(15)} F\n ${'ð'.repeat(15)} F\n`;
    expect(wide.length).toBeLessThan(159);
    expect(treeOf(`${wide} b F\n`)?.isFull).toBe(Buffer.byteLength(`${wide} b F\n`) >= 159);
  });

  it('a region without a name is shown, and named in no line (REG-09)', () => {
    const simulated = withNames(['own']);
    simulated.command('region put  own');
    const tree = treeOf(simulated.command('region'));
    expect(tree?.regions.find(({ name }) => name === '')).toMatchObject({
      under: 'own',
      isValid: false,
    });
  });

  it('a list (REG-03, REG-05)', () => {
    expect(namesIn('*,a,b')).toEqual({ names: ['a', 'b'], isFull: false });
    expect(namesIn('-none-')).toEqual({ names: [], isFull: false });
    expect(namesIn('x'.repeat(126))?.isFull).toBe(false);
    expect(namesIn('x'.repeat(127))?.isFull).toBe(true);
    expect(namesIn('ø'.repeat(64))?.isFull).toBe(true);
    for (const reply of ['', 'Unknown command', 'Err - ??']) expect(namesIn(reply)).toBeNull();
  });

  it('one region only under the name that was asked for (REG-04)', () => {
    const region46 = region('no-46', 'no');
    expect(readGet(' no-46 (no) F', 'no-46')).toEqual({ region: region46 });
    expect(readGet(' no-46 ', 'no-46')).toEqual({ region: region('no-46', null, false) });
    expect(readGet(' #no-46 (#no) F', 'no-46')).toEqual({ region: region46 });
    expect(readGet(' ##no-46 (no) F', 'no-46')).toEqual({ region: null });
    expect(readGet(' no-461 (no) F', 'no-46')).toEqual({ region: null });
    expect(readGet('Err - unknown region', 'no-46')).toEqual({ region: null });
    for (const reply of ['', 'OK', 'Unknown command', 'no-46 F', ' no-46 (no) F extra']) {
      expect(readGet(reply, 'no-46')).toBeNull();
    }
  });

  it('the default (REG-06)', () => {
    expect(defaultOf(' default scope is no')).toEqual({ name: 'no' });
    expect(defaultOf(' default scope is #no')).toEqual({ name: 'no' });
    expect(defaultOf(' default scope is <null>')).toEqual({ name: null });
    for (const reply of ['', 'OK', 'Unknown command', ' default scope is now no']) {
      expect(defaultOf(reply)).toBeNull();
    }
  });

  it.each<[string, boolean]>([
    ['no-46', true],
    ['$private', true],
    ['a#b', true],
    ['Þórshöfn', true],
    ['x'.repeat(30), true],
    ['ø'.repeat(15), true],
    ['x'.repeat(31), false],
    ['ø'.repeat(16), false],
    ['', false],
    ['#no', false],
    ['a b', false],
    ['a.b', false],
    ['a\u0085b', false],
    ['a�b', false],
  ])('whether %s can be named (REG-09)', (name, valid) => {
    expect(isValidName(name)).toBe(valid);
  });

  it('tells a region by the mark of the home one from one that ends in it (REG-01)', async () => {
    const regions = wanted(bryggen.lat, bryggen.lon);
    const right = withNames([]);
    for (const line of linesOf(null, wish(regions), new Set())) right.command(line);
    right.command('region home no');
    const asked: string[] = [];
    const table = await readTable(ask(right, asked), []);
    if ('unanswered' in table) throw new Error('unanswered');
    expect(asked).toEqual(['region', 'region get no', 'region default']);
    expect(linesOf(table, wish(regions), new Set())).toEqual([]);

    const wrong = withNames([]);
    for (const { name, under } of regions) {
      const named = (one: string): string => (one === 'no' ? 'no^' : one);
      wrong.command(`region put ${named(name)}${under ? ` ${named(under)}` : ''}`);
    }
    const lines = linesOf(await read(wrong), wish(regions), new Set());
    expect(lines[0]).toMatch(/^region def /);
    for (const line of lines) expect(wrong.command(line)).not.toMatch(/^Err/);
    expect(wrong.find('no')?.name).toBe('no');
  });

  it('does not take one with two # for another (REG-08)', async () => {
    const simulated = withNames(['##no', '#eu']);
    const names = (await read(simulated)).regions.map(({ name, isValid }) => [name, isValid]);
    expect(names).toEqual([
      ['#no', false],
      ['eu', true],
    ]);
  });

  it('asks for what a cut tree did not show (REG-03, REG-05)', async () => {
    const names = Array.from({ length: 24 }, (_, i) => `region-number-${String(i)}`);
    const simulated = withNames(names);
    simulated.command('region denyf region-number-23');
    const asked: string[] = [];
    const result = await readTable(ask(simulated, asked), ['no']);
    if ('unanswered' in result) throw new Error('unanswered');
    expect(asked.slice(0, 3)).toEqual(['region', 'region list allowed', 'region list denied']);
    expect(asked).toContain('region get no');
    expect(asked.at(-1)).toBe('region default');
    expect(result.mayLack).toBe(true);
    expect(result.regions.map(({ name }) => name)).toContain('region-number-23');
  });

  it('asks for no wanted region where the lists are whole (REG-05)', async () => {
    const names = Array.from({ length: 8 }, (_, i) => `a-region-of-some-length-${String(i)}`);
    const simulated = withNames(names);
    names.slice(4).forEach((name) => simulated.command(`region denyf ${name}`));
    const asked: string[] = [];
    const result = await readTable(ask(simulated, asked), ['no']);
    expect(result).toMatchObject({ mayLack: false });
    expect(asked).toContain('region list denied');
    expect(asked).not.toContain('region get no');
    if ('unanswered' in result) throw new Error('unanswered');
    expect(result.regions.map(({ name }) => name).sort()).toEqual([...names].sort());
  });

  it('marks a listed name that cannot be named, and does not ask for it (REG-09)', async () => {
    const simulated = withNames(Array.from({ length: 24 }, (_, i) => `region-number-${String(i)}`));
    const asked: string[] = [];
    const result = await readTable((line) => {
      asked.push(line);
      return Promise.resolve(line === 'region list denied' ? 'a�b' : simulated.command(line));
    }, []);
    if ('unanswered' in result) throw new Error('unanswered');
    expect(result.regions.find(({ name }) => name === 'a�b')).toMatchObject({ isValid: false });
    expect(asked.filter((line) => line.includes('�'))).toEqual([]);
  });

  it.each([
    'region',
    'region list allowed',
    'region list denied',
    'region get region-number-8',
    'region default',
  ])('stops where %s is not answered, or with something else (REG-07)', async (command) => {
    const simulated = withNames(Array.from({ length: 24 }, (_, i) => `region-number-${String(i)}`));
    for (const reply of [null, 'Unknown command']) {
      const result = await readTable(
        (line) => Promise.resolve(line === command ? reply : simulated.command(line)),
        [],
      );
      expect(result).toEqual({ unanswered: command });
    }
  });
});

describe('simulated repeaters, set up anywhere and moved', () => {
  let state = 4;
  const random = (): number => (state = (state * 48271) % 2147483647) / 2147483647;
  const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)] as T;

  const places: Region[][] = [];
  while (places.length < 120) {
    const place = { lat: 54.6 + random() * 15, lon: 5 + random() * 20 };
    if (locate(place, site)) places.push(regionsAt(place, site) ?? []);
  }

  const OWN = ['own', 'Þórs', '$priv', '#tag', 'øy'];
  function simulate(hasDef: boolean): SimulatedTable {
    const simulated = new SimulatedTable({ hasDef });
    for (const { name, under } of pick(places)) {
      simulated.command(`region put ${name}${under ? ` ${under}` : ''}`);
    }
    const own = Math.floor(random() ** 2 * 24);
    for (let i = 0; i < own; i++) {
      const under =
        random() < 0.5 ? ` ${pick(['*', ...simulated.entries.map(({ name }) => name)])}` : '';
      simulated.command(`region put ${pick(OWN)}-${String(i)}${under}`);
    }
    for (const { name } of simulated.entries) {
      if (random() < 0.15) simulated.command(`region denyf ${name}`);
      if (random() > 0.2) continue;
      // Any nesting, without a ring.
      const under = pick(simulated.entries).name;
      if (!isAbove(simulated, name, under)) simulated.command(`region put ${name} ${under}`);
    }
    if (random() < 0.5) simulated.command(`region default ${pick(simulated.entries).name}`);
    if (random() < 0.2) simulated.command(`region home ${pick(simulated.entries).name}`);
    if (random() < 0.3) simulated.command('region denyf *');
    simulated.saves = 0;
    return simulated;
  }

  /** Whether a region is another, or above it. */
  function isAbove(simulated: SimulatedTable, name: string, other: string): boolean {
    for (let at: string | null = other; at !== null; at = simulated.parentName(at)) {
      if (at.replace(/^#/, '') === name.replace(/^#/, '')) return true;
    }
    return false;
  }

  function isRooted(simulated: SimulatedTable, name: string): boolean {
    let at: string | null = name;
    for (let steps = 0; at !== null && steps < 40; steps++) at = simulated.parentName(at);
    return at === null;
  }

  async function run(
    hasDef: boolean,
  ): Promise<{ refused: number; tooMany: number; right: number }> {
    const line: Line = { bytes: hasDef ? 158 : 100, hasDef };
    const seen = { refused: 0, tooMany: 0, right: 0 };
    for (let i = 0; i < 1000; i++) {
      const simulated = simulate(hasDef);
      const here = pick(places);
      const names = here.map(({ name }) => name);
      const custom = random() < 0.3 ? ['club', 'lag'] : [];
      const now = await read(simulated, [...names, ...custom]);
      const before = new Map(simulated.entries.map((entry) => [entry.name, { ...entry }]));
      const target = wish(here, {
        default: pick([undefined, null, ...names]),
        allows: random() < 0.8,
        custom,
      });
      const { removable, staying } = sortRegions(now, target, known, new Set());
      // Ours by the ticks, and now and then another by hand.
      const removed = new Set([
        ...removable.filter(() => random() < 0.8).map((one) => one.region.name),
        ...staying.filter(() => random() < 0.1),
      ]);
      const plan = planRegions(now, target, removed, line);
      if ('tooMany' in plan) {
        seen.tooMany++;
        continue;
      }
      const fine = new Set(names.filter((name) => before.get(name)?.denies === false));
      let refused = false;
      for (const sent of [...plan.before, ...plan.after]) {
        expect(Buffer.byteLength(sent)).toBeLessThanOrEqual(line.bytes);
        if (/^Err/.test(simulated.command(sent))) {
          refused = true;
          break;
        }
        for (const name of fine)
          expect([sent, name, simulated.find(name)?.denies]).toEqual([sent, name, false]);
      }
      if (refused) {
        expect(now.mayLack).toBe(true);
        expect(simulated.saves).toBe(0);
        seen.refused++;
        continue;
      }
      for (const name of names) expect([name, simulated.find(name)?.denies]).toEqual([name, false]);
      for (const { name } of simulated.entries) expect(isRooted(simulated, name)).toBe(true);
      for (const { name, denies } of before.values()) {
        const heard = name.replace(/^#/, '');
        const entry = simulated.find(name);
        if (names.includes(heard) || custom.includes(heard)) continue;
        if (!now.regions.some((one) => one.name === heard)) continue;
        if (removed.has(heard) && !(now.default === heard && target.default === undefined)) {
          expect([name, entry]).toEqual([name, null]);
        } else expect([name, entry?.denies]).toEqual([name, denies]);
      }
      expect(simulated.wildcard.denies).toBe(!target.allows);
      for (const name of custom)
        expect([name, simulated.find(name)?.denies]).toEqual([name, false]);
      expect(linesOf(await read(simulated, [...names, ...custom]), target, removed, line)).toEqual(
        [],
      );
      seen.right++;
    }
    return seen;
  }

  it('have every wanted region, and nothing else changed, at 1.18 (REG-20 to REG-28)', async () => {
    const { refused, right } = await run(true);
    expect(right).toBeGreaterThan(700);
    expect(refused).toBeLessThan(60);
  }, 60_000);

  it('have every wanted region, and nothing else changed, at 1.15 (REG-33)', async () => {
    const { refused, right } = await run(false);
    expect(right).toBeGreaterThan(700);
    // A sample of random repeaters: the count moves with the draw (36 to 65 of 1000 over seeds,
    // with the old tree too), and refusals are only where the repeater hides regions (mayLack).
    expect(refused).toBeLessThan(80);
  }, 60_000);
});

describe('after region save (REG-29)', () => {
  it('names wanted regions missing or denying floods, and removed ones still there', () => {
    const table = {
      allows: true,
      default: null,
      mayLack: false,
      regions: [
        { name: 'no', under: null, allows: true, isValid: true },
        { name: 'vestland', under: 'no', allows: false, isValid: true },
        { name: 'se', under: null, allows: true, isValid: true },
      ],
    };
    expect(afterSave(table, ['no', 'vestland', 'bergen'], new Set(['se', 'dk']))).toEqual({
      missing: ['vestland', 'bergen'],
      left: ['se'],
    });
  });
});
