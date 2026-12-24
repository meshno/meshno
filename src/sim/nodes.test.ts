import { describe, expect, it } from 'vitest';
import made from '../../countries/nodes.json';
import defaults from '../../countries/defaults.json';
import type { CountryFile } from '../domain/country';
import { resolveSettings, type ResolvedSettings } from '../domain/settings';
import { Mesh } from './mesh';
import { meshOf, type MadeNode, type MadeNodes } from './nodes';

const RADIO = { frequency: 869.618, bandwidth: 62.5, spreadingFactor: 8 };
const settings: CountryFile['settings'] = Object.fromEntries(
  Object.entries({ ...RADIO, dutyCycle: 10 }).map(([name, value]) => [name, { value, source: '' }]),
);
const settingsOf = (): ResolvedSettings => resolveSettings({ settings }, defaults);
const node = (kind: MadeNode['kind']): MadeNode => ({
  key: '0a0b0c',
  kind,
  name: 'Moana',
  country: 'mo',
  at: [0, 0],
  height: 0,
  regions: ['mo'],
});

describe('a made node', () => {
  it('has its country’s settings, and the delays for the repeaters it hears above 0 dB', () => {
    const { nodes } = meshOf(
      {
        nodes: [...Array.from({ length: 6 }, () => node('hill')), node('companion')],
        // Five repeaters, of which one is weak, and a companion.
        losses: [1, 2, 3, 4, 5, 6].map((i) => [0, i, i === 5 ? 148 : 130]),
      },
      settingsOf,
    );
    expect(nodes[0]).toMatchObject({
      kind: 'repeater',
      settings: { txDelay: 1.3, rxDelay: 3, floodMaxUnscoped: 6, dutyCycle: 10, regions: ['mo'] },
    });
    expect(nodes[1]?.settings.txDelay).toBe(1.2);
    const before = meshOf({ nodes: [node('hill')], losses: [] }, settingsOf, false);
    expect(before.nodes[0]?.settings).toMatchObject({
      regions: [],
      floodMaxUnscoped: 64,
      allowsUnscoped: true,
    });
    expect(nodes[6]?.kind).toBe('companion');
  });
});

describe('the made mesh', () => {
  it('has nodes, each with a key of its own, and carries a flood over the hills', () => {
    const { nodes, losses } = made as unknown as MadeNodes;
    expect(new Set(nodes.map(({ key }) => key)).size).toBe(nodes.length);
    const heard = new Set<number>();
    const mesh = new Mesh({
      ...meshOf({ nodes, losses }, settingsOf),
      radio: { ...RADIO, codingRate: 8 },
      seed: 1,
      onEvent: ({ kind, node }) => {
        if (kind === 'heard') heard.add(node);
      },
    });
    const hill = nodes.findIndex(({ kind }) => kind === 'hill');
    mesh.flood(hill, { type: 'channel', region: null, payloadBytes: 50 });
    mesh.advance(5 * 60_000);
    expect(heard.size).toBeGreaterThan(20);
  });
});
