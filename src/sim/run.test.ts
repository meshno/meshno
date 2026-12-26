import { expect, it } from 'vitest';
import defaults from '../../countries/defaults.json';
import { resolveSettings, type ResolvedSettings } from '../domain/settings';
import type { MadeNode } from './nodes';
import { linksOf, routeOf, send } from './run';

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
/** A companion and then repeaters, each hearing only the one before and after it. */
const chain = (repeaters: number): { nodes: MadeNode[]; losses: [number, number, number][] } => ({
  nodes: Array.from({ length: repeaters + 1 }, (_, i) => ({
    key: (0x0a0a0a + i * 0x010101).toString(16).padStart(6, '0'),
    kind: i === 0 ? 'companion' : 'hill',
    name: 'Moana',
    country: 'mo',
    at: [0, 0],
    height: 0,
    regions: ['mo'],
  })),
  losses: Array.from({ length: repeaters }, (_, i) => [i, i + 1, 130]),
});
const reached = (
  made: ReturnType<typeof chain>,
  region: string | null,
  hasRegions: boolean,
): number[] =>
  routeOf(send(made, settingsOf, [{ from: 0, region }], hasRegions)).map(({ to }) => to);

it('tells what happens to a message, in order, and from whom each repeater had it', () => {
  const made = chain(2);
  expect(linksOf(made, settingsOf)).toHaveLength(4);
  const told = send(made, settingsOf, [{ from: 0, region: null }], false);
  expect(told.map(({ kind, node }) => `${kind} ${String(node)}`)).toEqual([
    'sent 0',
    'ended 0',
    'sent 1',
    'ended 1',
    'sent 2',
    'ended 2',
  ]);
  const times = told.map(({ at }) => at);
  expect(times).toEqual(times.toSorted((a, b) => a - b));
  expect(routeOf(told)).toEqual([
    { from: 0, to: 1, message: 0, at: times[2] },
    { from: 1, to: 2, message: 0, at: times[4] },
  ]);
});

it('stops a message to a region at a repeater without it', () => {
  const made = chain(4);
  expect(reached(made, 'mo', true)).toEqual([1, 2, 3, 4]);
  const lacking = {
    ...made,
    nodes: made.nodes.map((node, i) => (i === 3 ? { ...node, regions: [] } : node)),
  };
  expect(reached(lacking, 'mo', true)).toEqual([1, 2]);
});

it('stops one without a region at the hop limit, where that is set', () => {
  const made = chain(9);
  expect(reached(made, null, false)).toHaveLength(9);
  expect(reached(made, null, true)).toHaveLength(6);
});

it('sends many at once, each repeated in its own region alone', () => {
  const line = chain(3);
  // One at each end of three repeaters, of which each region has one, and the middle none.
  const made = {
    nodes: [...line.nodes, { ...line.nodes[0], key: 'fafafa' } as MadeNode].map((node, i) => ({
      ...node,
      regions: i === 1 ? ['here'] : i === 3 ? ['there'] : [],
    })),
    losses: [...line.losses, [3, 4, 130]] as [number, number, number][],
  };
  const messages = [
    { from: 0, region: 'here', at: 0 },
    { from: 4, region: 'there', at: 5000 },
  ];
  const route = routeOf(send(made, settingsOf, messages, true));
  expect(route).toMatchObject([
    { from: 0, to: 1, message: 0 },
    { from: 4, to: 3, message: 1 },
  ]);
  expect(route[1]?.at).toBeGreaterThan(5000);
  const everywhere = messages.map((one) => ({ ...one, region: null }));
  expect(routeOf(send(made, settingsOf, everywhere, false))).toHaveLength(6);
});
