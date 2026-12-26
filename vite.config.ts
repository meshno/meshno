import { globSync, readFileSync } from 'node:fs';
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

const PLEX = 'node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin';
/** The editor of the country files, as it is in the repository, with its type and, beside it as there, the
 *  files it reads; the test country stays home (UI-99). */
const countryEditor = {
  name: 'country-editor',
  apply: 'build' as const,
  generateBundle(this: {
    emitFile: (file: { type: 'asset'; fileName: string; source: string | Uint8Array }) => string;
  }) {
    const read = (path: string): Uint8Array => readFileSync(new URL(path, import.meta.url));
    const emit = (name: string, source: string | Uint8Array): void => {
      this.emitFile({ type: 'asset', fileName: `countries/${name}`, source });
    };
    emit('plex-400.woff2', read(`${PLEX}-400-normal.woff2`));
    emit('plex-600.woff2', read(`${PLEX}-600-normal.woff2`));
    const index = (
      JSON.parse(readFileSync(new URL('countries/index.json', import.meta.url), 'utf8')) as {
        id: string;
        lab?: boolean;
      }[]
    ).filter(({ lab }) => !lab);
    emit('index.json', JSON.stringify(index));
    const files = index.flatMap(({ id }) => [`${id}.json`, `${id}/{areas,zones}*.json`]);
    const cwd = new URL('countries/', import.meta.url);
    for (const file of globSync(['editor.html', 'country.schema.json', 'defaults.json', ...files], {
      cwd,
    }))
      emit(file, read(`countries/${file}`));
  },
};

export default defineConfig({
  // Relative, so that one build runs at the root and as a preview below it.
  base: './',
  plugins: [svelte({ configFile: false }), countryEditor],
  css: { postcss: { plugins: [withoutUnused] } },
  // Country files are fetched when a place needs them, never inlined in the first paint, however
  // small: LabLand's are a few kB (README, "Budgets").
  build: { assetsInlineLimit: (path) => (path.includes('/countries/') ? false : undefined) },
  // GitHub's machines are slow, and some tests work through a whole country.
  test: { include: ['{src,tools}/**/*.test.ts'], testTimeout: 30_000 },
});
