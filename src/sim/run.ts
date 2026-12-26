// Messages on the simulated mesh, one alone or many at once: what happens to them, and when. It goes
// the same each time.
import type { ResolvedSettings } from '../domain/settings';
import { Mesh, type MeshEvent } from './mesh';
import { meshOf, type MadeNodes } from './nodes';

type Made = Pick<MadeNodes, 'nodes' | 'losses'>;
type SettingsOf = (country: string) => ResolvedSettings;

export interface Sending {
  /** The companion that sends it. */
  from: number;
  /** The region it is scoped to, or none. */
  region: string | null;
  /** When, ms from the start; no earlier than the one before. */
  at?: number;
}

/** `at` is in ms from the start, `node`, `from` and `message` are places in the lists. */
export type Happening = { at: number; node: number; message: number } & (
  | /** A node sends it, for `ms`; `from` is whom it had it from, null for the companion itself. */
    { kind: 'sent'; from: number | null; ms: number }
  | { kind: 'ended' }
  /** A copy was lost at the node, as others sent at the same time. */
  | { kind: 'collided' }
);

const SEED = 1;
/** Of a short text with its sender's name to a channel, encrypted. */
const CHANNEL_BYTES = 51;
const STEP_MS = 1000;

function makeMesh(
  made: Made,
  settingsOf: SettingsOf,
  hasRegions: boolean,
  onEvent?: (event: MeshEvent) => void,
): Mesh {
  const [first] = made.nodes;
  if (!first) throw new Error('no nodes');
  const { bandwidth, spreadingFactor, codingRate } = settingsOf(first.country);
  return new Mesh({
    ...meshOf(made, settingsOf, hasRegions),
    radio: {
      bandwidth: bandwidth.value,
      spreadingFactor: spreadingFactor.value,
      codingRate: codingRate.value,
    },
    seed: SEED,
    ...(onEvent && { onEvent }),
  });
}

/** Whom each node reaches, once for each direction. */
export const linksOf = (made: Made, settingsOf: SettingsOf): { from: number; to: number }[] =>
  makeMesh(made, settingsOf, true).links();

/**
 * All that happens to the messages, in order, until nobody repeats them any more. With `hasRegions`
 * repeaters have the regions and hop limits the site gives them.
 */
export function send(
  made: Made,
  settingsOf: SettingsOf,
  messages: readonly Sending[],
  hasRegions: boolean,
): Happening[] {
  const happenings: Happening[] = [];
  /** Each message's packet. */
  const ids: number[] = [];
  /** From whom each node has each message, by the copy it went by. */
  const sources = new Map<string, number>();
  const mesh = makeMesh(made, settingsOf, hasRegions, (event) => {
    const { at, node, packet } = event;
    // One is told of as it is sent, before its id is given.
    const known = ids.indexOf(packet.id);
    const message = known < 0 ? ids.length : known;
    const key = `${String(packet.id)}/${String(node)}`;
    if (event.kind === 'taken') sources.set(key, event.from);
    else if (event.kind === 'sent')
      happenings.push({
        ...{ kind: 'sent', at, node, message },
        from: sources.get(key) ?? null,
        ms: event.until - at,
      });
    else if (event.kind === 'ended') happenings.push({ kind: 'ended', at, node, message });
    else if (event.kind === 'lost' && event.why === 'collision')
      happenings.push({ kind: 'collided', at, node, message });
  });
  let now = 0;
  for (const { from, region, at = 0 } of messages) {
    if (at > now) mesh.advance(at - now);
    now = Math.max(now, at);
    ids.push(mesh.flood(from, { type: 'channel', region, payloadBytes: CHANNEL_BYTES }));
  }
  while (ids.some((id) => mesh.isUnderWay(id))) mesh.advance(STEP_MS);
  return happenings;
}

/** The repeaters that repeated a message, in order, from whom each had it, which it was and when. */
export const routeOf = (
  happenings: readonly Happening[],
): { from: number; to: number; message: number; at: number }[] =>
  happenings.flatMap((one) =>
    one.kind === 'sent' && one.from !== null
      ? [{ from: one.from, to: one.node, message: one.message, at: one.at }]
      : [],
  );
