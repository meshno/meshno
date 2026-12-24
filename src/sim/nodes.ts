// The simulated mesh's nodes, `countries/nodes.json`, set up as the site sets up a real one.
import { delaysFor, type ResolvedSettings } from '../domain/settings';
import type { MeshOptions, NodeSpec } from './mesh';
import { snrOf } from './radio';

export interface MadeNode {
  /** The first three bytes of its key, in hex. */
  key: string;
  /** Among houses, on a hill, or a companion in a hand. */
  kind: 'town' | 'hill' | 'companion';
  /** Of a repeater, the name the site gives one there (CTRY-50); of a companion, a listed place near. */
  name: string;
  country: string;
  at: [lon: number, lat: number];
  /** Of the ground, m. */
  height: number;
  /** Those the site gives a repeater there. */
  regions: string[];
  /** Of a companion: those it is inside, its country among them, which it may send to. */
  scopes?: string[];
}

/** What the story of `Why regions` tells in a country (UI-90), as its file and the mesh have it. */
export interface MadeStory {
  country: string;
  /** Where it begins, the companion there, and the region of its message. */
  place: string;
  companion: number;
  region: string;
  /** The repeater that stops the most of a message to a region when it does not carry it. */
  gap: { region: string; node: number };
}

/** Made by `tools/nodes.ts`. */
export interface MadeNodes {
  nodes: MadeNode[];
  /** Two nodes' places in the list, and what the land takes between them, dB. */
  losses: [number, number, number][];
  stories: MadeStory[];
}

/** A mesh in which one repeater has no regions. */
export const withGap = <T extends Pick<MadeNodes, 'nodes'>>(made: T, gap: number): T => ({
  ...made,
  nodes: made.nodes.map((node, i) => (i === gap ? { ...node, regions: [] } : node)),
});

/** Companions like to have it on; a repeater has its country's setting. */
const COMPANION_MULTI_ACKS = 1;
/** From this SNR on, dB, a neighbour counts for the delays (TIME-57). */
const COUNTS_ABOVE = 0;

/** The firmware's own, which is no limit (`repeater:906-907`). */
const NO_LIMIT = 64;

/**
 * Every node with its country's settings and, tuned, the delays for the neighbours it hears. Without
 * regions, as before they were used: none carried, and no limit for messages without one.
 */
export function meshOf(
  { nodes, losses }: Pick<MadeNodes, 'nodes' | 'losses'>,
  settingsOf: (country: string) => ResolvedSettings,
  hasRegions = true,
): Pick<MeshOptions, 'nodes' | 'losses'> {
  const neighbours = nodes.map(() => 0);
  const count = (from: number, to: number, loss: number): void => {
    const sender = nodes[from];
    if (!sender || sender.kind === 'companion') return;
    const { txPower, bandwidth } = settingsOf(sender.country);
    if (snrOf(txPower.value, loss, bandwidth.value) > COUNTS_ABOVE)
      neighbours[to] = (neighbours[to] ?? 0) + 1;
  };
  for (const [a, b, loss] of losses) {
    count(a, b, loss);
    count(b, a, loss);
  }
  return {
    losses,
    nodes: nodes.map(({ key, kind, country, regions }, i): NodeSpec => {
      const settings = settingsOf(country);
      const [, txDelay, directTxDelay, rxDelay] = delaysFor(settings.timing.value, neighbours[i]);
      const { unscoped, unscopedHops } = settings;
      return {
        key,
        kind: kind === 'companion' ? 'companion' : 'repeater',
        settings: {
          power: settings.txPower.value,
          txDelay,
          directTxDelay,
          multiAcks: kind === 'companion' ? COMPANION_MULTI_ACKS : settings.multiAcks.value,
          pathHashBytes: settings.pathHashMode.value + 1,
          rxDelay,
          dutyCycle: settings.dutyCycle.value,
          floodMax: settings.floodMax.value,
          floodMaxUnscoped:
            hasRegions && unscoped.value === 'limit' ? unscopedHops.value : NO_LIMIT,
          floodMaxAdvert: settings.floodMaxAdvert.value,
          loopDetect: settings.loopDetect.value,
          regions: hasRegions ? regions : [],
          allowsUnscoped: !hasRegions || unscoped.value !== 'drop',
        },
      };
    }),
  };
}
