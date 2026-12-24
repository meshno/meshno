import { expect, it } from 'vitest';
import defaults from '../../countries/defaults.json';
import { resolveSettings, type ResolvedSettings } from '../domain/settings';
import type { MadeNode } from './nodes';
import { pathOf, Run, type Message } from './run';

const settingsOf = (): ResolvedSettings =>
  resolveSettings(
    {
      settings: {
        frequency: { value: 869.618, source: '' },
        bandwidth: { value: 62.5, source: '' },
        spreadingFactor: { value: 8, source: '' },
        dutyCycle: { value: 10, source: '' },
      },
    },
    defaults,
  );
const node = (key: string, kind: MadeNode['kind']): MadeNode => ({
  key,
  kind,
  name: 'Moana',
  country: 'mo',
  at: [0, 0],
  height: 0,
  regions: ['mo'],
});

const NODES: MadeNode[] = [
  { ...node('0a0a0a', 'companion'), scopes: ['mo'] },
  node('0b0b0b', 'hill'),
  { ...node('0c0c0c', 'town'), regions: [] },
];
function start(hasRegions: boolean): { run: Run; told: string[] } {
  const told: string[] = [];
  const run = new Run(
    {
      nodes: NODES,
      losses: [
        [0, 1, 130],
        [1, 2, 130],
      ],
    },
    settingsOf,
    {
      node: (index, { id }, isSending) => {
        if (isSending) told.push(`${String(id)} at ${String(index)}`);
      },
      packet: ({ id }, from, to) => {
        told.push(`${String(id)} from ${String(from)} to ${String(to)}`);
      },
      lost: () => undefined,
      over: ({ id }) => {
        told.push(`${String(id)} over`);
      },
    },
    { seed: 1, hasRegions },
  );
  return { run, told };
}
const advance = (run: Run, seconds: number): void => {
  for (let i = 0; i < seconds * 10; i++) run.advance(100);
};

it('has a companion send now and then, and keeps the path each message took', () => {
  const { run, told } = start(false);
  expect(run.links).toHaveLength(2);
  run.advance(50);
  run.advance(50);
  expect(told).toEqual(['1 at 0', '1 from 0 to 1']);
  advance(run, 60);
  expect(told.filter((one) => one === '1 over')).toHaveLength(1);
  // One every 10 to 18 s, the newest first.
  // The hill hears both others, and has all but a little left.
  const [hill, town] = [run.loadOf(1), run.loadOf(2)];
  expect(hill.busy).toBeGreaterThan(hill.own);
  expect(hill.busy).toBeGreaterThan(town.busy);
  expect(hill.left).toBeGreaterThan(0.95);
  expect(hill.left).toBeLessThan(1);
  const ids = run.messages.map(({ id }) => id);
  expect(ids.length).toBeGreaterThan(3);
  expect(ids).toEqual(ids.toSorted((a, b) => b - a));
  expect(run.messages.at(-1)).toMatchObject({
    from: 0,
    region: null,
    hops: 2,
    isOver: true,
    route: [
      { from: 0, to: 1 },
      { from: 1, to: 2 },
    ],
  });
});

it('sends to a region with them on, at the same times, and stops where it is not carried', () => {
  const { run: before } = start(false);
  const { run: after, told } = start(true);
  advance(before, 60);
  advance(after, 60);
  expect(after.messages).toHaveLength(before.messages.length);
  // The last has it, as it hears it, but does not pass it on.
  expect(after.messages.at(-1)).toMatchObject({ region: 'mo', route: [{ from: 0, to: 1 }] });
  expect(after.messages.at(-1)?.sources).toEqual(
    new Map([
      [1, 0],
      [2, 1],
    ]),
  );
  expect(told).toContain('1 at 1');
  expect(told).not.toContain('1 at 2');
});

it('has two companions write to each other: by flood, then direct', () => {
  const at = (key: string, kind: MadeNode['kind'], lat: number): MadeNode => ({
    ...node(key, kind),
    scopes: ['mo'],
    at: [10, lat],
  });
  const none = (): void => undefined;
  const run = new Run(
    {
      nodes: [
        at('0a0a0a', 'companion', 60),
        at('0b0b0b', 'hill', 60.2),
        at('0c0c0c', 'companion', 60.4),
      ],
      losses: [
        [0, 1, 130],
        [1, 2, 130],
      ],
    },
    settingsOf,
    { node: none, packet: none, lost: none, over: none },
    { seed: 1, hasRegions: false },
  );
  const isDirectText = ({ type, isDirect }: Message): boolean => type === 'text' && isDirect;
  for (let i = 0; i < 20_000 && !run.messages.some(isDirectText); i++) run.advance(100);
  advance(run, 5);
  const direct = run.messages.findLast(isDirectText);
  // The two may have begun again, knowing the path: from their first text on.
  const talk = run.messages.filter(({ type }) => type !== 'channel').toReversed();
  const words = talk.map(({ type, isDirect }) => `${type}${isDirect ? ' direct' : ''}`);
  expect(words[0]).toBe('text');
  expect(words).toContain('path');
  expect(words).toContain('path direct');
  expect(run.messages.some(({ type, isAcked }) => type === 'text' && isAcked)).toBe(true);
  // Its path ends at whom it is for.
  expect(direct).toMatchObject({ hops: 1, route: [{ to: 1 }, { from: 1, to: direct?.to }] });
});

it('gives the path to whom it is for, else the longest', () => {
  const route = [
    { from: 0, to: 1 },
    { from: 1, to: 2 },
    { from: 2, to: 3 },
    { from: 1, to: 9 },
  ];
  expect(pathOf({ from: 0, to: 9, route })).toEqual([0, 1, 9]);
  expect(pathOf({ from: 0, to: 8, route })).toEqual([0, 1, 2, 3]);
  expect(pathOf({ from: 0, to: null, route: [] })).toEqual([0]);
});

it('sends the next text, not another try, once any try is acked', () => {
  const nodes: MadeNode[] = Array.from({ length: 6 }, (_, i) => ({
    ...node((0x0a0a0a + i * 0x010101).toString(16).padStart(6, '0'), 'hill'),
    ...((i === 0 || i === 5) && { kind: 'companion' as const, scopes: ['mo'] }),
    at: [10, 60 + i / 5],
  }));
  const none = (): void => undefined;
  let alongAgain = 0;
  let byFlood = 0;
  for (let seed = 0; seed < 10; seed++) {
    const run = new Run(
      {
        nodes,
        losses: nodes.slice(1).map((_, i): [number, number, number] => [i, i + 1, 135]),
      },
      settingsOf,
      { node: none, packet: none, lost: none, over: none },
      { seed, hasRegions: false },
    );
    const acked = new Set<number>();
    const seen = new Set<number>();
    for (let i = 0; i < 1500; i++) {
      run.advance(100);
      for (const { id, type, from, thread, attempt, isDirect } of run.messages) {
        if (type !== 'text' || seen.has(id)) continue;
        seen.add(id);
        // The try before it, of the same companion in the same conversation, was not acked by then.
        const last = run.messages.find(
          (one) => one.id < id && one.type === 'text' && one.from === from && one.thread === thread,
        );
        if (attempt > 1 && last) expect(acked.has(last.id)).toBe(false);
        // Along the path it knows, but the last time by flood.
        if (last?.isDirect && attempt === 2 && isDirect) alongAgain++;
        if (last?.isDirect && attempt === 3) {
          expect(isDirect).toBe(false);
          byFlood++;
        }
      }
      for (const { id, isAcked } of run.messages) if (isAcked) acked.add(id);
    }
  }
  expect(alongAgain).toBeGreaterThan(0);
  expect(byFlood).toBeGreaterThan(0);
});

it('has no companion write to one that it cannot reach', () => {
  const at = (key: string, kind: MadeNode['kind'], regions: string[], lat: number): MadeNode => ({
    ...{ key, kind, name: 'Moana', country: 'mo', at: [10, lat], height: 0, regions },
    ...(kind === 'companion' && { scopes: ['mo'] }),
  });
  const none = (): void => undefined;
  const run = new Run(
    {
      // The hill between them does not carry the region they share.
      nodes: [
        at('0a0a0a', 'companion', [], 60),
        at('0b0b0b', 'hill', [], 60.2),
        at('0c0c0c', 'companion', [], 60.4),
      ],
      losses: [
        [0, 1, 130],
        [1, 2, 130],
      ],
    },
    settingsOf,
    { node: none, packet: none, lost: none, over: none },
    { seed: 1, hasRegions: false },
  );
  for (let i = 0; i < 6000; i++) {
    run.advance(100);
    expect(run.messages.every(({ type }) => type === 'channel')).toBe(true);
  }
});
