// Makes our copy of the map's style, `src/map/light.json` and `src/map/dark.json` (MAP-08), from
// VersaTiles' styles, which are CC0. To run, from the project's folder: node tools/style.ts
import { writeFileSync } from 'node:fs';
import { MAP_HOST } from '../src/map/host.ts';

interface Layer {
  id: string;
  type: string;
  source?: string;
  minzoom?: number;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
}
/** What is written. */
interface Ours {
  sources: Record<string, object>;
  layers: { id: string }[];
  [key: string]: unknown;
}
interface Style {
  sources: Record<string, { tiles: string[]; maxzoom: number }>;
  layers: Layer[];
  [key: string]: unknown;
}

const STYLES = `https://${MAP_HOST}/assets/styles`;
const TILES = 'versatiles-shortbread';
/** Forest, fields, ice and rock, which colour the land further out than the tiles do (MAP-03). */
const LAND = 'versatiles-landcover';
/**
 * What each source is called in our copy, and its credit, with links that open in the map's page.
 * As short as each source allows (MAP-06): OpenStreetMap accepts "© OpenStreetMap" linked to its
 * copyright page; ESA asks for more than this.
 */
const OURS: Record<string, { id: string; attribution: string }> = {
  [TILES]: {
    id: 'background',
    attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
  },
  [LAND]: {
    id: 'landcover',
    attribution:
      '<a href="https://esa-worldcover.org/en/data-access">ESA WorldCover</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)',
  },
};
/**
 * Relief, shaded by MapLibre from the host's copy of Mapterhorn's heights (MAP-03). Up
 * to zoom 8 and stretched beyond, so that few of its heavy tiles are asked for.
 */
const RELIEF = {
  source: {
    type: 'raster-dem',
    tiles: [`https://${MAP_HOST}/tiles/elevation-raster/{z}/{x}/{y}`],
    // Drawn at twice its size: MapLibre rounds the zoom for heights where it floors it for vector
    // tiles, so at 512 it asks for two to four times as many, and they look the same.
    tileSize: 1024,
    encoding: 'terrarium',
    maxzoom: 8,
    attribution: '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>',
  },
  /** By theme; drawn over the land and under water, roads and names. */
  paint: {
    light: {
      'hillshade-shadow-color': '#3d5245',
      'hillshade-highlight-color': '#ffffff',
      'hillshade-accent-color': '#3d5245',
      'hillshade-exaggeration': 0.35,
    },
    dark: {
      'hillshade-shadow-color': '#000000',
      'hillshade-highlight-color': '#5a6b60',
      'hillshade-accent-color': '#000000',
      'hillshade-exaggeration': 0.4,
    },
  },
  below: 'water-area',
  /** Further out, the globe would ask for many of its tiles; a phone's first view is out there. */
  minzoom: 3,
};
/** Names that stay, without their sign. The other signs are left out, as their sheet is 229 kB (MAP-81). */
const NAMED = ['symbol-transit-station', 'symbol-transit-airfield', 'symbol-transit-airport'];
/** Names that are shown further out than in the source, so that a country can be known. */
const FURTHER_OUT: Record<string, number> = {
  'label-place-capital': 3,
  'label-place-statecapital': 4,
  'label-place-city': 5,
};

for (const [name, from] of [
  ['light', 'colorful'],
  ['dark', 'colorful-dark'],
] as const) {
  const response = await fetch(`${STYLES}/${from}/style.json`);
  if (!response.ok) throw new Error(`${from}: ${String(response.status)}`);
  const style = (await response.json()) as Style;
  const text = JSON.stringify(withRelief(ours(style), name));
  writeFileSync(new URL(`../src/map/${name}.json`, import.meta.url), `${text}\n`);
}

/** The tiles and the land under them, on a globe, without signs and sky (MAP-01, MAP-03, MAP-09). */
function ours({ version, glyphs, projection, sources, layers }: Style): Ours {
  const kept = Object.entries(OURS).map(([from, { id, attribution }]): [string, object] => {
    const source = sources[from];
    if (!source) throw new Error(`no source ${from}`);
    return [id, { type: 'vector', tiles: source.tiles, maxzoom: source.maxzoom, attribution }];
  });
  return {
    version,
    glyphs,
    projection,
    sources: Object.fromEntries(kept),
    layers: layers
      .filter(({ source: from }) => from === undefined || from in OURS)
      .filter(({ id, layout }) => !layout?.['icon-image'] || NAMED.includes(id))
      .filter(({ paint = {} }) => !Object.keys(paint).some((key) => key.endsWith('-pattern')))
      .map((layer) => ({
        ...layer,
        ...(layer.source && { source: OURS[layer.source]?.id }),
        ...(FURTHER_OUT[layer.id] && { minzoom: FURTHER_OUT[layer.id] }),
        ...(layer.layout && { layout: withoutIcon(layer.layout) }),
      })),
  };
}

function withRelief(style: Ours, theme: 'light' | 'dark'): Ours {
  const at = style.layers.findIndex(({ id }) => id.startsWith(RELIEF.below));
  if (at < 0) throw new Error(`no layer ${RELIEF.below}`);
  const relief = {
    id: 'relief',
    type: 'hillshade',
    source: 'relief',
    minzoom: RELIEF.minzoom,
    paint: RELIEF.paint[theme],
  };
  return {
    ...style,
    sources: { ...style.sources, relief: RELIEF.source },
    layers: [...style.layers.slice(0, at), relief, ...style.layers.slice(at)],
  };
}

function withoutIcon(layout: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(layout).filter(([key]) => !key.startsWith('icon-')));
}
