import { describe, expect, it } from 'vitest';
import {
  bytesOf,
  Mesh,
  rxDelayOf,
  type MeshEvent,
  type MeshOptions,
  type NodeSettings,
  type NodeSpec,
  type Packet,
} from './mesh';
import { airtimeOf } from '../domain/timing';
import { scoreOf } from './radio';

const RADIO = { bandwidth: 62.5, spreadingFactor: 8, codingRate: 8 };
const SETTINGS: NodeSettings = {
  power: 22,
  txDelay: 1.2,
  directTxDelay: 0.6,
  pathHashBytes: 2,
  multiAcks: 0,
  rxDelay: 3,
  dutyCycle: 10,
  floodMax: 64,
  floodMaxUnscoped: 6,
  floodMaxAdvert: 8,
  loopDetect: 'minimal',
  regions: ['north'],
  allowsUnscoped: true,
};
const MESSAGE = { type: 'channel', region: null, payloadBytes: 50 } as const;

const node = (index: number, settings: Partial<NodeSettings> = {}): NodeSpec => ({
  key: (0x0a0b0c + index * 0x010101).toString(16).padStart(6, '0'),
  kind: 'repeater',
  settings: { ...SETTINGS, ...settings },
});
type Losses = MeshOptions['losses'];
/** Each hears only the next, at 6 dB. */
const line = (count: number, settings: Partial<NodeSettings> = {}): NodeSpec[] =>
  Array.from({ length: count }, (_, i) => node(i, settings));
const inLine = (count: number): Losses =>
  Array.from({ length: count - 1 }, (_, i) => [i, i + 1, 140]);
/** Each hears those near it in the list, the nearer the better. */
const inCrowd = (count: number): Losses =>
  Array.from({ length: count }, (_, i) =>
    Array.from({ length: i }, (_, j): [number, number, number] => [j, i, 125 + 5 * (i - j)]),
  ).flat();

function meshOf(nodes: NodeSpec[], options: Partial<MeshOptions> = {}): [Mesh, MeshEvent[]] {
  const events: MeshEvent[] = [];
  const mesh = new Mesh({
    nodes,
    losses: inLine(nodes.length),
    radio: RADIO,
    seed: 1,
    fading: 0,
    onEvent: (event) => events.push(event),
    ...options,
  });
  return [mesh, events];
}
const MINUTE = 60_000;
const sendersOf = (events: MeshEvent[]): number[] =>
  events.filter(({ kind }) => kind === 'sent').map(({ node }) => node);
const whys = (events: MeshEvent[], index: number): string[] =>
  events.flatMap((event) =>
    event.node === index && (event.kind === 'dropped' || event.kind === 'lost') ? [event.why] : [],
  );

it('gives the links that can be read, both ways', () => {
  const [mesh] = meshOf(line(4), {
    losses: [
      [0, 1, 140],
      [1, 2, 150],
      [2, 3, 160],
    ],
  });
  expect(mesh.links().map(({ from, to }) => [from, to])).toEqual([
    [0, 1],
    [1, 0],
    [1, 2],
    [2, 1],
  ]);
});

describe('the firmware’s reckoning', () => {
  it('scores a reception by its SNR and length', () => {
    expect(scoreOf(-11, 8, 64)).toBe(0);
    expect(scoreOf(-5, 8, 64)).toBeCloseTo(0.375);
    expect(scoreOf(10, 8, 64)).toBe(1);
  });

  it('holds back what was heard weakly, from 50 ms to 32 s', () => {
    expect(rxDelayOf(0, 0, 1000)).toBe(0);
    expect(rxDelayOf(3, 1, 1000)).toBe(0);
    expect(rxDelayOf(3, 0.81, 1000)).toBe(0);
    expect(rxDelayOf(3, 0, 1000)).toBe(1544);
    expect(rxDelayOf(20, 0, 5000)).toBe(32_000);
  });

  it('counts the path and the transport codes as bytes', () => {
    const packet: Packet = {
      ...{ ...MESSAGE, id: 1, path: ['0a0b', '0b0c'], hashBytes: 2 },
      ...{
        route: 'flood',
        origin: 0,
        to: null,
        carries: null,
        acks: null,
        isExtra: false,
        thread: 0,
      },
    };
    expect(bytesOf(packet)).toBe(56);
    expect(bytesOf({ ...packet, region: 'north' })).toBe(60);
  });
});

describe('a flood', () => {
  it('goes from repeater to repeater, each passing it on once with its hash in the path', () => {
    const [mesh, events] = meshOf(line(4));
    mesh.flood(0, MESSAGE);
    mesh.advance(MINUTE);
    expect(sendersOf(events)).toEqual([0, 1, 2, 3]);
    expect(events.findLast(({ kind }) => kind === 'sent')?.packet.path).toEqual([
      '0b0c',
      '0c0d',
      '0d0e',
    ]);
    expect(whys(events, 0)).toEqual(['seen']);
  });

  it('is on the path of the copies each went by', () => {
    const [mesh, events] = meshOf(line(12), { losses: inCrowd(12), fading: 2 });
    mesh.flood(0, MESSAGE);
    mesh.advance(MINUTE);
    const paths = new Map(
      events.flatMap(({ kind, node, packet }) => (kind === 'sent' ? [[node, packet.path]] : [])),
    );
    const taken = events.filter((event) => event.kind === 'taken');
    expect(taken.length).toBeGreaterThan(5);
    for (const { node, from } of taken)
      if (paths.has(node)) expect(paths.get(node)?.slice(0, -1)).toEqual(paths.get(from));
  });

  it('waits up to 5 airtimes × txdelay before it is passed on', () => {
    const waits = Array.from({ length: 200 }, (_, seed) => {
      const [mesh, events] = meshOf(line(2), { seed });
      mesh.flood(0, MESSAGE);
      mesh.advance(MINUTE);
      const queued = events.find((event) => event.kind === 'queued');
      return queued ? queued.due - queued.at : NaN;
    });
    // 54 bytes at SF 8, 62.5 kHz and 4/8 take 673 ms.
    expect(Math.min(...waits)).toBeLessThan(200);
    expect(Math.max(...waits)).toBeGreaterThan(3700);
    expect(Math.max(...waits)).toBeLessThanOrEqual(5 * Math.trunc(673 * 1.2));
  });

  it('tells which copy each goes by: with rxdelay the stronger, though it came later', () => {
    // 2 hears 0 weakly and at once, and 1 well a little after.
    const [mesh, events] = meshOf(line(3, { txDelay: 0, rxDelay: 20 }), {
      losses: [
        [0, 1, 120],
        [1, 2, 120],
        [0, 2, 155],
      ],
    });
    const id = mesh.flood(0, MESSAGE);
    expect(mesh.isUnderWay(id)).toBe(true);
    mesh.advance(MINUTE);
    const at2 = events.filter(({ node }) => node === 2);
    expect(at2.find(({ kind }) => kind === 'heard')).toMatchObject({ from: 0 });
    expect(at2.filter(({ kind }) => kind === 'taken')).toMatchObject([{ from: 1 }]);
    expect(mesh.isUnderWay(id)).toBe(false);
  });

  it('stops where a repeater does not carry its region', () => {
    const nodes = line(4);
    nodes[2] = node(2, { regions: ['south'] });
    const [mesh, events] = meshOf(nodes);
    mesh.flood(0, { ...MESSAGE, region: 'north' });
    mesh.advance(MINUTE);
    expect(sendersOf(events)).toEqual([0, 1]);
    expect(whys(events, 2)).toEqual(['region']);
  });

  it('stops without a region at the hop limit, or where none are let through', () => {
    const [limited, events] = meshOf(line(5, { floodMaxUnscoped: 2 }));
    limited.flood(0, MESSAGE);
    limited.advance(MINUTE);
    expect(sendersOf(events)).toEqual([0, 1, 2]);
    expect(whys(events, 3)).toEqual(['hop limit']);
    events.length = 0;
    limited.flood(0, { ...MESSAGE, region: 'north' });
    limited.advance(MINUTE);
    expect(sendersOf(events)).toEqual([0, 1, 2, 3, 4]);

    const [closed, dropped] = meshOf(line(2, { allowsUnscoped: false }));
    closed.flood(0, MESSAGE);
    closed.advance(MINUTE);
    expect(whys(dropped, 1)).toEqual(['region']);
  });

  it('has a limit of its own for adverts', () => {
    const [mesh, events] = meshOf(line(4, { floodMaxAdvert: 1 }));
    mesh.flood(0, { ...MESSAGE, type: 'advert' });
    mesh.advance(MINUTE);
    expect(sendersOf(events)).toEqual([0, 1]);
    expect(whys(events, 2)).toEqual(['hop limit']);
  });

  it('is taken as a loop where others have the same hash', () => {
    const nodes = line(4);
    for (const [i, one] of nodes.entries()) if (i > 0) one.key = 'aabbcc';
    const [mesh, events] = meshOf(nodes);
    mesh.flood(0, MESSAGE);
    mesh.advance(MINUTE);
    expect(whys(events, 3)).toEqual(['loop']);
  });

  it('is not passed on by a companion', () => {
    const nodes = line(3);
    nodes[1] = { ...node(1), kind: 'companion' };
    const [mesh, events] = meshOf(nodes);
    mesh.flood(0, MESSAGE);
    mesh.advance(MINUTE);
    expect(sendersOf(events)).toEqual([0]);
    expect(whys(events, 1)).toEqual(['companion']);
  });
});

describe('a text to another', () => {
  const TEXT = { region: null, payloadBytes: 52 };
  /** Two companions with three repeaters in a line between them, and one repeater aside. */
  const pair = (): NodeSpec[] =>
    line(6).map((one, i) => (i === 0 || i === 4 ? { ...one, kind: 'companion' } : one));
  const LOSSES: Losses = [...inLine(5), [2, 5, 140]];
  // With other seeds the path sent back may meet the end of its own flood, and be lost.
  const sentOf = (events: MeshEvent[]): string[] =>
    events.flatMap(({ kind, node, packet: { type, route } }) =>
      kind === 'sent' ? [`${type} ${route} ${String(node)}`] : [],
    );
  /** Two that found the path between them. */
  function acquainted(): [Mesh, MeshEvent[], NodeSpec[]] {
    const nodes = pair();
    const [mesh, events] = meshOf(nodes, { losses: LOSSES, seed: 2 });
    mesh.text(0, 4, TEXT);
    mesh.advance(MINUTE);
    return [mesh, events, nodes];
  }

  it('goes as a flood at first, and the path comes back both ways', () => {
    const [mesh, events] = meshOf(pair(), { losses: LOSSES, seed: 2 });
    const { id, timeout } = mesh.text(0, 4, TEXT);
    expect(timeout).toBe(500 + 16 * Math.trunc(airtimeOf(54, RADIO)));
    mesh.advance(MINUTE);
    const sent = sentOf(events);
    // The one aside passes on a flood, and nothing direct.
    expect(sent.filter((one) => one.startsWith('text')).toSorted()).toEqual(
      [0, 1, 2, 3, 5].map((i) => `text flood ${String(i)}`),
    );
    expect(sent.find((one) => one.startsWith('path flood'))).toBe('path flood 4');
    expect(sent.filter((one) => one.startsWith('path direct'))).toEqual(
      [0, 1, 2, 3].map((i) => `path direct ${String(i)}`),
    );
    expect(events.filter(({ kind }) => kind === 'acked')).toMatchObject([{ node: 0, text: id }]);
  });

  it('then goes along the path, and so does its ack, whatever the regions and hop limits', () => {
    const [mesh, events, nodes] = acquainted();
    events.length = 0;
    for (const { settings } of nodes)
      Object.assign(settings, { allowsUnscoped: false, floodMax: 0 });
    const { id, timeout } = mesh.text(4, 0, TEXT);
    // Three hops of two bytes are in the packet.
    expect(timeout).toBe(500 + (Math.trunc(airtimeOf(60, RADIO)) * 6 + 250) * 4);
    mesh.advance(MINUTE);
    expect(sentOf(events)).toEqual([
      ...[4, 3, 2, 1].map((i) => `text direct ${String(i)}`),
      ...[0, 1, 2, 3].map((i) => `ack direct ${String(i)}`),
    ]);
    expect(events.filter(({ kind }) => kind === 'acked')).toMatchObject([{ node: 4, text: id }]);
  });

  it('has its ack sent twice where the companion does that, direct only', () => {
    const [mesh, events, nodes] = acquainted();
    // The ack that came with the path, by flood, was one.
    expect(events.filter(({ packet }) => packet.isExtra)).toEqual([]);
    for (const { kind, settings } of nodes) if (kind === 'companion') settings.multiAcks = 1;
    events.length = 0;
    const { id } = mesh.text(4, 0, TEXT);
    mesh.advance(MINUTE);
    const acks = events.filter((e) => e.kind === 'sent' && e.packet.type === 'ack');
    // The first repeater has two of a different kind, and passes both on; the next knows them as one.
    expect(acks.map(({ node }) => node).toSorted()).toEqual([0, 0, 1, 1, 2, 3]);
    expect(acks.filter(({ packet }) => packet.isExtra).map(({ node }) => node)).toEqual([0]);
    expect(events.filter(({ kind }) => kind === 'acked')).toMatchObject([{ node: 4, text: id }]);
  });

  it('is a flood again when the path is forgotten', () => {
    const [mesh, events] = acquainted();
    mesh.forgetPath(0, 4);
    events.length = 0;
    mesh.text(0, 4, TEXT);
    mesh.advance(MINUTE);
    expect(sentOf(events)[0]).toBe('text flood 0');
  });
});

describe('the air', () => {
  it('loses both of two sent at once by nodes that do not hear each other', () => {
    const [mesh, events] = meshOf(line(3));
    mesh.flood(0, MESSAGE);
    mesh.flood(2, MESSAGE);
    mesh.advance(500);
    expect(whys(events, 1)).toContain('collision');
    mesh.advance(500);
    expect(events.filter(({ kind }) => kind === 'heard')).toEqual([]);
    expect(whys(events, 1)).toEqual(['collision', 'collision']);
  });

  // 0 is heard weakly and 2 well, at 1; they do not hear each other. A packet of 56 bytes has 131 ms of
  // preamble, its header until 182 ms, and ends after 673.
  const receivedAt1 = (first: 0 | 2, after: number, loss = 125): number[] => {
    const [mesh, events] = meshOf(line(3), {
      losses: [
        [0, 1, 140],
        [1, 2, loss],
      ],
    });
    mesh.flood(first, MESSAGE);
    mesh.advance(after);
    mesh.flood(first === 0 ? 2 : 0, MESSAGE);
    mesh.advance(1500);
    return events.flatMap((e) => (e.kind === 'heard' && e.node === 1 ? [e.from] : []));
  };

  it('keeps the stronger of two that comes first, whenever the other comes', () => {
    for (const after of [0, 10, 100, 300, 500]) expect(receivedAt1(2, after)).toEqual([2]);
  });

  it('changes to a stronger one that breaks the header of the first', () => {
    expect(receivedAt1(0, 5)).toEqual([2]);
    expect(receivedAt1(0, 100)).toEqual([2]);
    expect(receivedAt1(0, 170)).toEqual([2]);
  });

  it('loses both where the stronger comes after the header, or is hardly stronger', () => {
    expect(receivedAt1(0, 300)).toEqual([]);
    expect(receivedAt1(0, 100, 139)).toEqual([]);
    expect(receivedAt1(0, 100, 136)).toEqual([2]);
  });

  it('is received by one that was busy, if enough of the preamble is left', () => {
    // The first ends while the second has only begun.
    expect(receivedAt1(0, 640)).toEqual([0, 2]);
  });

  it('waits while another is heard sending', () => {
    const [mesh, events] = meshOf(line(2));
    mesh.flood(0, MESSAGE);
    mesh.advance(200);
    mesh.flood(1, MESSAGE);
    mesh.advance(MINUTE);
    const [first, second] = events.filter((event) => event.kind === 'sent');
    expect(second?.at).toBeGreaterThanOrEqual(first?.until ?? Infinity);
    expect(whys(events, 0)).not.toContain('collision');
  });

  it('is not used beyond the duty cycle', () => {
    const [mesh, events] = meshOf([node(0, { dutyCycle: 1 })]);
    for (let i = 0; i < 360; i++) {
      mesh.flood(0, MESSAGE);
      mesh.advance(10_000);
    }
    const onAir = events.reduce(
      (sum, event) => sum + (event.kind === 'sent' ? event.until - event.at : 0),
      0,
    );
    expect(mesh.allowanceLeft(0)).toBeLessThan(0.1);
    // An hour's worth saved up, and what the hour gives.
    expect(onAir).toBeGreaterThan(60_000);
    expect(onAir).toBeLessThanOrEqual(72_000);
  });

  it('loses less with the delays of a busy place than with none', () => {
    const collisions = (txDelay: number): number => {
      let count = 0;
      for (let seed = 0; seed < 20; seed++) {
        const [mesh, events] = meshOf(line(12, { txDelay }), { seed, losses: inCrowd(12) });
        mesh.flood(0, MESSAGE);
        mesh.advance(MINUTE);
        count += events.filter((event) => event.kind === 'lost').length;
      }
      return count;
    };
    expect(collisions(2)).toBeLessThan(collisions(0.1) / 2);
  });

  it('is the same again from the same seed, and other from another', () => {
    const run = (seed: number): string => {
      const [mesh, events] = meshOf(line(6), { seed, fading: 2 });
      mesh.flood(0, MESSAGE);
      mesh.advance(MINUTE);
      return JSON.stringify(events);
    };
    expect(run(7)).toBe(run(7));
    expect(run(7)).not.toBe(run(8));
  });
});
