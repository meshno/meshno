// The demo of a direct message through the messages of others (UI-90, MAP-100). It is staged, not
// simulated: how fast it goes, how much others send and where it is lost are set here, to show the
// idea. Both ways the others send the same; only how far that spreads differs. Times are as seen, ms.
import { kmToPoint, type Position } from '../domain/geo';
import { randomFrom } from './mesh';
import type { MadeNode } from './nodes';

/** The direct message: a hop, and the wait before the next. */
const HOP_MS = 1100;
const REST_MS = 250;
/** Without regions it is lost at the hop this far along its path. */
const LOST_AT = 0.6;
/** The others: how often one writes, how long a repeater sends, and the most it waits first. */
const EVERY_MS = 220;
const SEND_MS = 750;
const WAIT_MS = 250;
/** What a repeater has heard and not sent yet, at most, in the time that takes. */
const QUEUE_MS = 800;
/** They have begun so long before. */
const LEAD_MS = 9000;
/** Of those who write, so many are near where the direct message then is, km. */
const NEAR_PART = 0.6;
const NEAR_KM = 300;
/** A region that is written to has so many repeaters, and one in so many messages goes to the
 *  writer's largest such region, not the smallest. */
const REGION = { least: 4, most: 45 };
const LARGER_EVERY = 5;
const SEED = 1;
/** Of the direct message's path: a long hop costs more than two short ones, and each costs so much. */
const LONG_COSTS = 1.5;
const HOP_COSTS = 250;

/** A packet on its way from one node to another, by their places in the list. */
export interface Step {
  at: number;
  from: number;
  to: number;
  ms: number;
}

export interface Staged {
  /** The direct message, hop by hop; it is lost at the end of the last if `isLost`. */
  hops: Step[];
  isLost: boolean;
  end: number;
  /** What collides with it. */
  intruder: Step | null;
  /** The others', in order: each time one sends, each packet that is then repeated, each collision. */
  others: (
    | { kind: 'sends'; at: number; node: number; ms: number; message: number }
    | ({ kind: 'passes'; message: number } & Step)
    | { kind: 'collides'; at: number; node: number }
  )[];
}

type Links = readonly { from: number; to: number }[];

export function stage(
  nodes: readonly MadeNode[],
  links: Links,
  path: readonly number[],
  hasRegions: boolean,
): Staged {
  const heardBy = Map.groupBy(links, ({ from }) => from);
  const near = (node: number): number[] => (heardBy.get(node) ?? []).map(({ to }) => to);
  const all = path.slice(1).map((to, i): Step => ({
    ...{ from: path[i] ?? to, to, ms: HOP_MS },
    at: i * (HOP_MS + REST_MS),
  }));
  const hops = hasRegions ? all : all.slice(0, Math.ceil(all.length * LOST_AT));
  const last = hops.at(-1);
  const end = last ? last.at + last.ms : 0;
  const others = trafficOf(nodes, near, all, hasRegions).filter(({ at }) => at <= end);
  const intruders = last ? near(last.to).filter((node) => !path.includes(node)) : [];
  const [from] = intruders.sort(
    (a, b) => kmBetween(nodes, b, last?.to ?? b) - kmBetween(nodes, a, last?.to ?? a),
  );
  const intruder = hasRegions || !last || from === undefined ? null : { ...last, from };
  return { hops, isLost: !hasRegions, end, intruder, others };
}

/** Each message spreads from repeater to repeater, in its region or everywhere. A repeater that is
 *  sending misses what comes. The direct message's own repeaters keep still as it passes. */
function trafficOf(
  nodes: readonly MadeNode[],
  near: (node: number) => number[],
  hops: readonly Step[],
  hasRegions: boolean,
): Staged['others'] {
  // Of its own for who writes and for how it spreads, so that both ways the same are written.
  const random = randomFrom(SEED);
  const wait = randomFrom(SEED + 1);
  const sizes = new Map<string, number>();
  for (const name of nodes.flatMap(({ regions }) => regions))
    sizes.set(name, (sizes.get(name) ?? 0) + 1);
  const end = (hops.at(-1)?.at ?? 0) + HOP_MS;
  const isKept = (node: number, at: number): boolean =>
    hops.some(
      (hop) =>
        (hop.from === node || hop.to === node) && at < hop.at + HOP_MS && at + SEND_MS > hop.at,
    );
  const told: Staged['others'] = [];
  const seen = new Set<string>();
  /** When each sends, the last one last. */
  const sending = new Map<number, number[]>();
  const regionOf: (string | null)[] = [];
  /** Who hears a message, from whom, and when: the next one last. */
  const heard: { at: number; node: number; from: number | null; message: number }[] = [];
  const hear = (one: (typeof heard)[number]): void => {
    const later = heard.findLastIndex(({ at }) => at >= one.at);
    heard.splice(later + 1, 0, one);
  };
  for (let at = -LEAD_MS; at < end; at += EVERY_MS) {
    const now = hops.findLast((hop) => hop.at <= at)?.to ?? hops[0]?.from ?? 0;
    const isNear = random() < NEAR_PART;
    const from = nodes.flatMap(({ kind }, i) =>
      kind !== 'companion' && (!isNear || kmBetween(nodes, i, now) < NEAR_KM) ? [i] : [],
    );
    const node = from[Math.floor(random() * from.length)];
    if (node === undefined) continue;
    const regions = (nodes[node]?.regions ?? [])
      .map((name) => ({ name, size: sizes.get(name) ?? 0 }))
      .filter(({ size }) => size >= REGION.least && size <= REGION.most)
      .sort((a, b) => a.size - b.size);
    const message = regionOf.length;
    const region = regions.at(message % LARGER_EVERY === 0 ? -1 : 0);
    if (!region) continue;
    regionOf.push(hasRegions ? region.name : null);
    hear({ at, node, from: null, message });
  }
  for (let one = heard.pop(); one; one = heard.pop()) {
    const { at, node, from, message } = one;
    const { kind, regions } = nodes[node] ?? {};
    const region = regionOf[message] ?? null;
    const key = `${String(message)}/${String(node)}`;
    if (at > end || seen.has(key) || kind === 'companion') continue;
    if (region !== null && !regions?.includes(region)) continue;
    const starts = sending.get(node) ?? [];
    const free = Math.max((starts.at(-1) ?? -Infinity) + SEND_MS, at);
    const start = free + (from === null ? 0 : wait() * WAIT_MS);
    if (isKept(node, start) || isKept(node, at)) continue;
    if (free > at + QUEUE_MS || starts.some((sent) => sent < at && at < sent + SEND_MS)) {
      told.push({ kind: 'collides', at, node });
      continue;
    }
    sending.set(node, [...starts, start]);
    seen.add(key);
    if (from !== null)
      told.push({ kind: 'passes', at: at - SEND_MS, from, to: node, ms: SEND_MS, message });
    told.push({ kind: 'sends', at: start, node, ms: SEND_MS, message });
    for (const to of near(node)) hear({ at: start + SEND_MS, node: to, from: node, message });
  }
  return told.sort((a, b) => a.at - b.at);
}

function kmBetween(nodes: readonly MadeNode[], a: number, b: number): number {
  const [lon, lat] = nodes[a]?.at ?? [0, 0];
  return kmToPoint({ lat, lon }, nodes[b]?.at ?? [0, 0]);
}

/** From a node to the one nearest a place, in its own country, by hops that are rather many
 *  than long (Dijkstra). */
export function pathTo(
  nodes: readonly MadeNode[],
  links: Links,
  from: number,
  [lat, lon]: readonly [number, number],
): number[] {
  const kmTo = ({ at }: { at: Position }): number => kmToPoint({ lat, lon }, at);
  const to = nodes.reduce(
    (best, node, i) =>
      node.kind !== 'companion' && kmTo(node) < kmTo(nodes[best] ?? node) ? i : best,
    nodes.findIndex(({ kind }) => kind !== 'companion'),
  );
  const best = new Map([[from, { cost: 0, path: [from] }]]);
  const costOf = (node: number): number => best.get(node)?.cost ?? Infinity;
  const open = new Set([from]);
  while (open.size > 0) {
    const node = [...open].reduce((a, b) => (costOf(b) < costOf(a) ? b : a));
    open.delete(node);
    if (node !== from && nodes[node]?.kind === 'companion') continue;
    for (const link of links.filter((one) => one.from === node)) {
      if (nodes[link.to]?.country !== nodes[from]?.country) continue;
      const cost = costOf(node) + kmBetween(nodes, node, link.to) ** LONG_COSTS + HOP_COSTS;
      if (cost >= costOf(link.to)) continue;
      best.set(link.to, { cost, path: [...(best.get(node)?.path ?? []), link.to] });
      open.add(link.to);
    }
  }
  return best.get(to)?.path ?? [from];
}
