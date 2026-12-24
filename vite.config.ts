import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

/** What MapLibre styles that the page never makes: its own controls but the credit, and popups. */
const UNUSED =
  /maplibregl-(popup|ctrl-(group|icon|zoom|compass|geolocate|fullscreen|shrink|terrain|globe|scale|logo)|user-location|cooperative|desktop-message|mobile-message|pseudo-fullscreen|track-pointer)/;

interface Node {
  parent?: (Node & { nodes?: unknown[]; type: string }) | undefined;
  source?: { input: { file?: string } } | undefined;
  remove(): void;
}

const isMapLibre = (node: Node): boolean =>
  node.source?.input.file?.includes('maplibre-gl') ?? false;

/** Their rules left out of MapLibre's style sheet, to keep the map in its 460 kB (MAP-80). */
const withoutUnused = {
  postcssPlugin: 'maplibre-without-unused',
  Rule(rule: Node & { selectors: string[] }) {
    if (!isMapLibre(rule)) return;
    const kept = rule.selectors.filter((selector) => !UNUSED.test(selector));
    if (kept.length === rule.selectors.length) return;
    const { parent } = rule;
    if (kept.length > 0) rule.selectors = kept;
    else rule.remove();
    if (parent?.type === 'atrule' && parent.nodes?.length === 0) parent.remove();
  },
  AtRule(atRule: Node & { name: string; params: string }) {
    if (isMapLibre(atRule) && atRule.name === 'keyframes' && UNUSED.test(atRule.params))
      atRule.remove();
  },
};

export default defineConfig({
  // Relative, so that one build runs at the root and as a preview below it.
  base: './',
  plugins: [svelte({ configFile: false })],
  css: { postcss: { plugins: [withoutUnused] } },
  // Country files are fetched when a place needs them, never inlined in the first paint, however
  // small: LabLand's are a few kB (README, "Budgets").
  build: { assetsInlineLimit: (path) => (path.includes('/countries/') ? false : undefined) },
  test: { include: ['{src,tools}/**/*.test.ts'] },
});
