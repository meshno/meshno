// The map: MapLibre, our style, and what is drawn over it (chapter 10). Loaded after the first paint.
import { LEFT, withRoom } from './room';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  AttributionControl,
  Map as MapLibre,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Place, Position } from '../domain/geo';
import { PacketMotion } from './motion';
import { SITE_EASE } from './ease';
import { HEAT } from './heat';
import { MESSAGE_COLOURS, Packets, type Packet } from './packets';
import type { Mosaic } from './mosaic';
import { along, type PathShapes } from './path';
import type { Shapes } from './shapes';

export type Theme = 'light' | 'dark';
export type Bounds = [number, number, number, number];
export interface Free {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface MapEvents {
  /** A press while a place is asked for. */
  press: (place: Place) => void;
  moved: (place: Place) => void;
  /** The pin, while it is dragged (MAP-104). */
  dragged: (place: Place) => void;
  background: (isThere: boolean) => void;
  /** A repeater of the simulated mesh pressed (MAP-101). */
  repeater: (index: number) => void;
  /** A repeater pressed on the map while one is picked (MAP-56). */
  pick: (key: string) => void;
}

/**
 * What moves: a packet out along the path or back, a flood spreading from the companion, or the
 * packet under way stopping where it is (MAP-54, MAP-91, MAP-92).
 */
export type Moving =
  | { kind: 'out' | 'back'; line: Position[]; ms: number }
  | { kind: 'flood'; at: Position; ms: number }
  /** A repeater heard passing on our flood lights up for a moment (MAP-93). */
  | { kind: 'blink'; at: Position; ms: number }
  | { kind: 'stop' };

/** The companion's repeaters that share a position, while one is picked (MAP-56). */
export interface Pickable {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    properties: { key: string; name: string };
    geometry: { type: 'Point'; coordinates: [number, number] };
  }[];
}

/** The simulated mesh (MAP-99): `id` is the node's, or the link's, place in its list. */
export interface MeshShapes {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    id: number;
    properties: {
      kind: 'town' | 'hill' | 'companion' | 'link' | 'sender' | 'receiver' | 'missed';
      /** Of both ends of a message. */
      name?: string;
    };
    geometry:
      | { type: 'Point'; coordinates: [number, number] }
      | { type: 'LineString'; coordinates: [number, number][] };
  }[];
}

/** The path a message took. `isAlone`: there is no other, and nothing steps back for it. */
export interface Route {
  shapes: MeshShapes;
  colour: number;
  isAlone: boolean;
}

/** The style's tile sources (MAP-03). */
const BACKGROUND = ['background', 'landcover', 'relief'];
const NOTHING: Shapes = { type: 'FeatureCollection', features: [] };
const NO_PATH: PathShapes = { type: 'FeatureCollection', features: [] };
const NO_PICKS: Pickable = { type: 'FeatureCollection', features: [] };
const NO_MESH: MeshShapes = { type: 'FeatureCollection', features: [] };
const NO_MOSAIC: Mosaic = { type: 'FeatureCollection', features: [] };
/** Of a node or link: the message it has, by its place in the colours, and whether it sends. */
const COLOUR_NOW = ['number', ['feature-state', 'colour'], -1];
const BUSY_NOW = ['number', ['feature-state', 'busy'], 0];
const IS_MISSED = ['==', ['get', 'kind'], 'missed'];
const IS_CHOSEN = ['boolean', ['feature-state', 'isChosen'], false];
const IS_SENDING = ['boolean', ['feature-state', 'isSending'], false];
const FONT = ['noto_sans_regular'];
const COLOURS = {
  light: {
    own: '#0a6c62',
    near: '#4a5cb0',
    across: '#9a3412',
    plain: '#e6ebe4',
  },
  dark: { own: '#5eead4', near: '#a9b6ff', across: '#f97316', plain: '#1b242c' },
};
/** Soft, and told apart; as many as `TILE_COLOURS` (MAP-102). */
const TILES = {
  light: ['#e8a598', '#8fc1e3', '#f2d16b', '#a8d08d', '#c9a7dd', '#f4b183', '#7fcdbb', '#e6a4c4'],
  dark: ['#c96f5f', '#4b8fc0', '#b8963a', '#6b9c4e', '#9068ab', '#c07a45', '#3f9c89', '#b0638b'],
} as const;
const styles = import.meta.glob<{ default: StyleSpecification }>('./*.json');

export class RegionMap {
  readonly #map: MapLibre;
  readonly #events: MapEvents;
  #theme: Theme;
  #language: string;
  #lit = NOTHING;
  #path = NO_PATH;
  #pathKey: string | null = null;
  #picks = NO_PICKS;
  #guide = NOTHING;
  #mosaic = NO_MOSAIC;
  #tile: string | null = null;
  #around = NOTHING;
  #mesh = { nodes: NO_MESH, links: NO_MESH };
  /** The path a message took, and its place in the colours. */
  #route: Route | null = null;
  /** Its nodes are coloured by how busy their air is, not by message. */
  #isHeat = false;
  /** The region it was sent to. */
  #region = NOTHING;
  /** The simulated mesh's packets under way, while it is shown. */
  #packets: Packets | null = null;
  /** The packet under way, drawn as a marker each frame while it moves (MAP-54, MAP-91). */
  readonly #motion = new PacketMotion();
  #line: Position[] = [];
  #packet: Marker | null = null;
  #bubble: Marker | null = null;
  #frame = 0;
  #marker: Marker | null = null;
  #canPut = false;
  #retry: ReturnType<typeof setTimeout> | null = null;
  #fold: ReturnType<typeof setTimeout> | undefined;
  #free: Free = { top: 0, right: 0, bottom: 0, left: 0 };
  /** A first view not yet fitted, as the map had no size. */
  #pending: Bounds | null = null;
  /** The user is moving the map: no automatic move is made meanwhile (MAP-62). */
  #isHeld = false;

  static async make(
    container: HTMLElement,
    options: { theme: Theme; language: string; view: Bounds; free: Free; events: MapEvents },
  ): Promise<RegionMap> {
    setWorkerUrl(new URL(workerUrl, location.href).href);
    return new RegionMap(container, options, await styleOf(options.theme, options.language));
  }

  private constructor(
    container: HTMLElement,
    { theme, language, view, free, events }: Parameters<typeof RegionMap.make>[1],
    style: StyleSpecification,
  ) {
    this.#theme = theme;
    this.#language = language;
    this.#events = events;
    this.#map = new MapLibre({
      container,
      style,
      bounds: view,
      fitBoundsOptions: { padding: withRoom(free, container) },
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxZoom: 19,
      fadeDuration: 100,
      cooperativeGestures: false,
    });
    this.#map.touchZoomRotate.disableRotation();
    this.#fitFirst(view, free);
    // Where the map looks, for the tests to read; also after a move, as a map without tiles, or
    // with something moving on it, is not idle.
    const tell = (): void => {
      const { lng, lat } = this.#map.getCenter();
      container.dataset.view = [lng, lat, this.#map.getZoom()].map((n) => n.toFixed(5)).join(' ');
    };
    this.#map.on('idle', tell);
    this.#map.on('moveend', tell);
    // Shown when the map appears, folded to its button after 5 s or at the first press, pan,
    // pinch or zoom, as OpenStreetMap's attribution guidelines allow (MAP-06). A drag folds it in
    // MapLibre itself.
    this.#map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
    const fold = (): void => {
      container
        .querySelector('.maplibregl-ctrl-attrib')
        ?.classList.remove('maplibregl-compact-show');
    };
    this.#fold = setTimeout(fold, CREDIT_MS);
    for (const type of ['mousedown', 'touchstart', 'wheel'] as const) this.#map.once(type, fold);
    this.#map.on('style.load', () => {
      this.#draw();
    });
    this.#map.on('error', ({ error }) => {
      if (!('status' in error) && !/fetch|load|network/i.test(error.message))
        throw new Error(error.message);
      this.#events.background(false);
      // Until it comes: the map asks for a tile again only when it is needed anew. Once for all
      // that failed meanwhile.
      this.#retry ??= setTimeout(() => {
        this.#retry = null;
        for (const source of BACKGROUND) this.#map.refreshTiles(source);
      }, RETRY_MS);
    });
    this.#map.on('sourcedata', ({ sourceId, isSourceLoaded }) => {
      if (sourceId === 'background' && isSourceLoaded) this.#events.background(true);
    });
    // A repeater pressed while one is picked; the list stays the main way (MAP-56, MAP-57).
    this.#map.on('click', 'picks', ({ features }) => {
      const key: unknown = features?.[0]?.properties.key;
      if (typeof key === 'string') this.#events.pick(key);
    });
    this.#map.on('mouseenter', 'picks', () => {
      this.#map.getCanvas().style.cursor = 'pointer';
    });
    this.#map.on('mouseleave', 'picks', () => {
      this.#map.getCanvas().style.cursor = this.#canPut ? 'crosshair' : '';
    });
    this.#map.on('click', ({ lngLat, point }) => {
      // Beside the globe the map gives the nearest place on its edge (MAP-09).
      if (this.#map.project(lngLat).dist(point) > 2) return;
      // Only to put a place: regions are chosen in the list (MAP-31).
      if (this.#canPut) this.#events.press(placeOf(lngLat));
      else if (this.#mesh.nodes.features.length > 0) this.#pressMesh(point);
    });
  }

  async setTheme(theme: Theme): Promise<void> {
    if (theme === this.#theme) return;
    this.#theme = theme;
    this.#packets?.setColours(MESSAGE_COLOURS[theme]);
    this.#map.setStyle(await styleOf(theme, this.#language), { diff: false });
  }

  /** One region stands out, and the others step back (MAP-31). Only that one is drawn anew. */
  light(shapes: Shapes): void {
    this.#lit = shapes;
    this.#update(['lit']);
  }

  /**
   * The path to a repeater (MAP-49 to MAP-53); a path to the same one that changed fades out as
   * the new comes (MAP-90). Another repeater's simply goes.
   */
  showPath(path: PathShapes, key: string | null): void {
    const isSame = key === this.#pathKey;
    this.#pathKey = key;
    const legs = (shapes: PathShapes): string =>
      JSON.stringify(shapes.features.filter(({ geometry }) => geometry.type === 'LineString'));
    const old = this.#path;
    this.#path = path;
    this.#update(['path']);
    if (!isSame || legs(old) === legs(path) || legs(old) === '[]' || isStill()) return;
    void this.#map.getSource<GeoJSONSource>('old-path')?.setData(old);
    if (!this.#map.getLayer('old-path')) return;
    this.#map.setPaintProperty('old-path', 'line-opacity-transition', { duration: 0 });
    this.#map.setPaintProperty('old-path', 'line-opacity', 0.6);
    requestAnimationFrame(() => {
      this.#map.setPaintProperty('old-path', 'line-opacity-transition', { duration: FADE_MS });
      this.#map.setPaintProperty('old-path', 'line-opacity', 0);
    });
  }

  /**
   * Not with reduced motion: the history says the same (MAP-61). Rings and blinks are the
   * browser's own animations; the packet is moved each frame while it moves, and only then (MAP-60).
   */
  move(moving: Moving): void {
    if (isStill()) return;
    const now = performance.now();
    if (moving.kind === 'flood' || moving.kind === 'blink') {
      this.#burst(moving.kind === 'flood' ? 'ring' : 'blink', moving.at, moving.ms);
      return;
    }
    if (moving.kind === 'stop') this.#motion.stop(now);
    else if (moving.kind === 'back') this.#motion.back(now);
    else {
      this.#line = moving.line;
      this.#motion.out(now, moving.ms);
    }
    this.#frame ||= requestAnimationFrame(() => {
      this.#tick();
    });
  }

  #tick(): void {
    const at = this.#motion.at(performance.now());
    if (!at) {
      this.#packet?.remove();
      this.#packet = null;
      this.#frame = 0;
      return;
    }
    this.#packet ??= new Marker({ element: dot('packet') }).setLngLat([0, 0]).addTo(this.#map);
    const element = this.#packet.getElement();
    this.#packet.setLngLat(along(this.#line, at.s));
    element.style.opacity = String(at.opacity);
    // Waiting for its answer, it pulses by itself: no frames are drawn for it (MAP-60).
    element.classList.toggle('waiting', at.isWaiting);
    this.#frame = at.isWaiting
      ? 0
      : requestAnimationFrame(() => {
          this.#tick();
        });
  }

  /** A ring spreading, or a blink, as the browser animates it, gone at its end (MAP-92, MAP-93). */
  #burst(kind: 'ring' | 'blink', at: Position, ms: number): void {
    const element = dot(kind);
    const inner = element.firstElementChild as HTMLElement;
    inner.style.animationDuration = `${String(ms)}ms`;
    const marker = new Marker({ element }).setLngLat(at).addTo(this.#map);
    inner.addEventListener('animationend', () => marker.remove(), { once: true });
  }

  /** A limit's reach while it is changed (MAP-36), or where the nearest country begins (MAP-24). */
  showGuide(guide: Shapes): void {
    this.#guide = guide;
    this.#update(['guide']);
  }

  /** The repeaters to pick from; once one is chosen, its path instead (MAP-56 to MAP-58). */
  showPicks(picks: Pickable): void {
    this.#picks = picks;
    this.#update(['picks']);
  }

  /** A country's regions of one level, or nothing (MAP-102). */
  showMosaic(mosaic: Mosaic | null): void {
    this.#mosaic = mosaic ?? NO_MOSAIC;
    this.#update(['mosaic']);
  }

  /** One of them stands out, over where else it is carried; the others step back (MAP-103). */
  showTile(name: string | null, around: Shapes | null): void {
    this.#tile = name;
    this.#around = around ?? NOTHING;
    this.#update(['around']);
    if (!this.#map.getLayer('mosaic-area')) return;
    for (const [layer, property, value] of this.#mosaicPaint())
      this.#map.setPaintProperty(layer, property as never, value as never);
  }

  /** What changes as one is chosen: always by the region, as a fixed value cannot turn into that. */
  #mosaicPaint(): [layer: string, name: string, value: unknown][] {
    const isIt = ['==', ['get', 'name'], this.#tile ?? ''];
    const by = (chosen: number, other: number, none: unknown): unknown[] => [
      'case',
      isIt,
      chosen,
      this.#tile === null ? none : other,
    ];
    // What a place has from outside steps back for what it is inside (MAP-104).
    return [
      [
        'mosaic-area',
        'fill-opacity',
        by(0.65, 0.14, ['case', ['==', ['get', 'colour'], -1], 0.18, 0.55]),
      ],
      ['mosaic-line', 'line-opacity', by(1, 0.35, 0.7)],
      ['mosaic-line', 'line-width', by(2.5, 0.8, 1)],
      ['mosaic-point', 'circle-radius', by(10, 5, 6)],
      ['mosaic-name', 'text-opacity', by(1, 0.6, 1)],
    ];
  }

  #drawMosaic(add: (layer: object) => void): void {
    const { plain, near } = COLOURS[this.#theme];
    const ink = this.#theme === 'light' ? '#1a2a26' : '#e6ebe4';
    const colours = TILES[this.#theme].flatMap((colour, i) => [i, colour]);
    const paint: Record<string, Record<string, unknown>> = {};
    for (const [layer, name, value] of this.#mosaicPaint()) (paint[layer] ??= {})[name] = value;
    this.#map.addSource('around', { type: 'geojson', data: NOTHING });
    this.#map.addSource('mosaic', { type: 'geojson', data: NO_MOSAIC });
    const ofKind = (kind: string): unknown[] => ['==', ['get', 'kind'], kind];
    add({
      id: 'around-area',
      type: 'fill',
      source: 'around',
      filter: ofKind('area'),
      paint: { 'fill-color': near, 'fill-opacity': 0.24 },
    });
    add({
      id: 'mosaic-area',
      type: 'fill',
      source: 'mosaic',
      filter: ofKind('area'),
      paint: {
        ...paint['mosaic-area'],
        'fill-color': ['match', ['get', 'colour'], ...colours, near],
        'fill-antialias': false,
      },
    });
    add({
      id: 'mosaic-line',
      type: 'line',
      source: 'mosaic',
      filter: ofKind('line'),
      paint: { ...paint['mosaic-line'], 'line-color': ink },
    });
    add({
      id: 'mosaic-cell',
      type: 'line',
      source: 'mosaic',
      filter: ofKind('cell'),
      paint: { 'line-color': ink, 'line-width': 1.2, 'line-opacity': 0.6 },
    });
    add({
      id: 'around-line',
      type: 'line',
      source: 'around',
      filter: ofKind('line'),
      paint: { 'line-color': near, 'line-width': 2, 'line-dasharray': [3, 2] },
    });
    add({
      id: 'mosaic-point',
      type: 'circle',
      source: 'mosaic',
      filter: ofKind('point'),
      paint: {
        ...paint['mosaic-point'],
        'circle-color': near,
        'circle-stroke-color': plain,
        'circle-stroke-width': 2,
      },
    });
    add({
      id: 'mosaic-name',
      type: 'symbol',
      source: 'mosaic',
      filter: ofKind('name'),
      layout: {
        'text-field': [
          'case',
          ['==', ['get', 'title'], ['get', 'name']],
          ['get', 'name'],
          ['concat', ['get', 'title'], '\n', ['get', 'name']],
        ],
        'text-font': FONT,
        'text-size': 12,
        'text-padding': 4,
        // The larger first, where there is not room for all.
        'symbol-sort-key': ['-', 0, ['get', 'size']],
      },
      paint: {
        ...paint['mosaic-name'],
        'text-color': ink,
        'text-halo-color': plain,
        'text-halo-width': 1.6,
      },
    });
  }

  /** The simulated mesh, or nothing (MAP-99). */
  showMesh(mesh: { nodes: MeshShapes; links: MeshShapes } | null): void {
    this.#mesh = mesh ?? { nodes: NO_MESH, links: NO_MESH };
    this.#update(['mesh-nodes', 'mesh-links']);
    for (const source of ['mesh-nodes', 'mesh-links'])
      if (this.#map.getSource(source)) this.#map.removeFeatureState({ source });
    this.#packets?.remove();
    this.showRoute(null);
    this.showRegion(null);
    this.#packets = mesh && new Packets(this.#map, MESSAGE_COLOURS[this.#theme]);
  }

  /** A packet of it goes to one that can hear it, in the time it is on the air. */
  sendPacket(packet: Omit<Packet, 'start'>): void {
    this.#packets?.send({ ...packet, start: performance.now() });
  }

  /** It was lost there: to a collision, or on one that was sending itself. */
  losePacket(key: string): void {
    this.#packets?.lose(key, performance.now());
  }

  /** The repeater nearest to a press, which is larger than a small point. */
  #pressMesh({ x, y }: { x: number; y: number }): void {
    const found = this.#map.queryRenderedFeatures(
      [
        [x - PRESS, y - PRESS],
        [x + PRESS, y + PRESS],
      ],
      { layers: ['mesh-nodes'], filter: ['!=', ['get', 'kind'], 'companion'] },
    );
    const from = (id: unknown): number => {
      const [lon = 0, lat = 0] =
        this.#mesh.nodes.features[Number(id)]?.geometry.coordinates.flat() ?? [];
      const at = this.#map.project([lon, lat]);
      return Math.hypot(at.x - x, at.y - y);
    };
    const [nearest] = found.map(({ id }) => Number(id)).sort((a, b) => from(a) - from(b));
    if (nearest !== undefined) this.#events.repeater(nearest);
  }

  /** Colours the mesh by how busy the air is, or by message again (MAP-101). */
  showHeat(isHeat: boolean): void {
    this.#isHeat = isHeat;
    this.#repaint();
  }

  /** What a node or link does now. Only its paint changes: a quiet mesh draws nothing (MAP-60). */
  setMesh(
    of: 'nodes' | 'links',
    id: number,
    state: { colour?: number; isSending?: boolean; busy?: number; isChosen?: boolean },
  ): void {
    if (this.#map.getSource(`mesh-${of}`))
      this.#map.setFeatureState({ source: `mesh-${of}`, id }, state);
  }

  /** The path one message took, the rest stepping back, or nothing. */
  showRoute(route: Route | null): void {
    this.#route = route;
    this.#update(['mesh-route']);
    this.#repaint();
  }

  #repaint(): void {
    this.#packets?.dim((this.#route !== null && !this.#route.isAlone) || this.#isHeat);
    if (!this.#map.getLayer('mesh-nodes')) return;
    for (const [layer, name, value] of this.#routePaint())
      this.#map.setPaintProperty(layer, name as never, value as never);
  }

  /** The region that message was sent to, under its path, or nothing. */
  showRegion(region: Shapes | null): void {
    this.#region = region ?? NOTHING;
    this.#update(['mesh-region']);
  }

  /** Where the place is, and whether a press puts it (MAP-20, MAP-21). */
  setPlace(place: Place | null, canPut: boolean): void {
    this.#canPut = canPut;
    this.#map.getCanvas().style.cursor = canPut ? 'crosshair' : '';
    if (!place) {
      this.#marker?.remove();
      this.#marker = null;
      return;
    }
    const isNew = !this.#marker;
    if (!this.#marker) {
      this.#marker = new Marker({ element: target() }).setLngLat([place.lon, place.lat]);
      const marker = this.#marker;
      marker.on('drag', () => {
        this.#events.dragged(placeOf(marker.getLngLat()));
      });
      marker.on('dragend', () => {
        this.#events.moved(placeOf(marker.getLngLat()));
      });
    }
    this.#marker.setDraggable(canPut);
    // Where it was just dragged to it stays: put again, it would be let go of.
    const { lat, lon } = placeOf(this.#marker.getLngLat());
    if (isNew || lat !== place.lat || lon !== place.lon)
      this.#marker.setLngLat([place.lon, place.lat]).addTo(this.#map);
  }

  /** Close enough to see its surroundings (MAP-23). */
  goTo(place: Place, free: Free): void {
    if (this.#isHeld) return;
    const { lat, lon } = place;
    this.#pending = null;
    const offset: [number, number] = [(free.left - free.right) / 2, (free.top - free.bottom) / 2];
    this.#map.flyTo({
      center: [lon, lat],
      zoom: 13,
      offset,
      speed: FLY_SPEED,
      animate: !isStill(),
    });
  }

  /** Where the map looks, to come back to (MAP-30). */
  view(): { center: [number, number]; zoom: number } {
    const { lng, lat } = this.#map.getCenter();
    return { center: [lng, lat], zoom: this.#map.getZoom() };
  }

  /** Back to a view from `view()`, easing; not with reduced motion (MAP-30). */
  back({ center, zoom }: { center: [number, number]; zoom: number }): void {
    if (this.#isHeld) return;
    this.#pending = null;
    this.#map.easeTo({ ...MOVE, center, zoom, easing: SITE_EASE, animate: !isStill() });
  }

  /** Moved only if it is not where the map can be seen (MAP-23). */
  keepInView(place: Place, free: Free): void {
    if (this.#isHeld) return;
    const { lat, lon } = place;
    this.#pending = null;
    const { x, y } = this.#map.project([lon, lat]);
    const { clientWidth: width, clientHeight: height } = this.#map.getContainer();
    const isSeen =
      x > free.left + IN_SIGHT &&
      x < width - free.right - IN_SIGHT &&
      y > free.top + IN_SIGHT &&
      y < height - free.bottom - IN_SIGHT;
    if (isSeen) return;
    const offset: [number, number] = [(free.left - free.right) / 2, (free.top - free.bottom) / 2];
    this.#map.easeTo({ ...MOVE, center: [lon, lat], offset, animate: !isStill() });
  }

  /**
   * The first view stays fitted to where the card leaves the map free, as the map gets its size,
   * until the user or the page moves it. Made before it had a size, MapLibre fitted
   * nothing and showed 0°, 0°.
   */
  #fitFirst(view: Bounds, free: Free): void {
    this.#free = free;
    this.#pending = view;
    // A resize comes with an event of its own, which is not the user's.
    this.#map.on('movestart', ({ originalEvent }: { originalEvent?: unknown }) => {
      const isUser =
        originalEvent instanceof MouseEvent ||
        originalEvent instanceof KeyboardEvent ||
        (typeof TouchEvent !== 'undefined' && originalEvent instanceof TouchEvent);
      if (isUser) {
        this.#pending = null;
        this.#isHeld = true;
      }
    });
    this.#map.on('moveend', () => {
      this.#isHeld = false;
    });
    this.#map.on('resize', () => {
      this.#fitPending();
    });
    this.#fitPending();
  }

  /** Where the card leaves the map free, as it changes: kept for the next fit, never a move (MAP-64). */
  setFree(free: Free): void {
    this.#free = free;
  }

  #fitPending(): void {
    const container = this.#map.getContainer();
    if (!this.#pending || container.clientWidth <= LEFT || container.clientHeight <= LEFT) return;
    const padding = withRoom(this.#free, container);
    const [west, south, east, north] = this.#pending;
    const fitted = this.#map.cameraForBounds(this.#pending, { padding })?.zoom ?? 0;
    // The countries' middle in the middle of what is free, never so far out that a strip of map
    // above a phone's sheet shows half the world.
    this.#map.easeTo({
      center: [(west + east) / 2, (south + north) / 2],
      zoom: Math.max(fitted, FIRST_ZOOM),
      offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2],
      duration: 0,
    });
  }

  /** How close all of it can be shown. */
  zoomFor(bounds: Bounds, free: Free): number {
    const padding = withRoom(free, this.#map.getContainer());
    return this.#map.cameraForBounds(bounds, { padding })?.zoom ?? 0;
  }

  /** `closest`: no closer than this zoom; the path, as close as a place found (MAP-23, MAP-98). */
  bringIntoView(bounds: Bounds, free: Free, closest = 14, ms = MOVE.duration): void {
    if (this.#isHeld) return;
    this.#pending = null;
    this.#map.fitBounds(bounds, {
      duration: ms,
      padding: withRoom(free, this.#map.getContainer()),
      maxZoom: closest,
      animate: !isStill(),
    });
  }

  /** What somebody at a place says, over it, or nothing (UI-90). */
  say(at: Position | null, words = ''): void {
    this.#bubble?.remove();
    this.#bubble = null;
    if (!at) return;
    const element = document.createElement('div');
    element.className = 'bubble';
    const inner = document.createElement('span');
    inner.textContent = words;
    element.append(inner);
    this.#bubble = new Marker({ element, anchor: 'bottom', offset: [0, -16] })
      .setLngLat(at)
      .addTo(this.#map);
  }

  /** While a story is told the page alone moves the map (UI-90). */
  hold(isHeld: boolean): void {
    const { dragPan, scrollZoom, boxZoom, doubleClickZoom, touchZoomRotate, keyboard } = this.#map;
    for (const hand of [dragPan, scrollZoom, boxZoom, doubleClickZoom, touchZoomRotate, keyboard])
      if (isHeld) hand.disable();
      else hand.enable();
    touchZoomRotate.disableRotation();
  }

  zoom(by: number): void {
    this.#map.easeTo({ zoom: this.#map.getZoom() + by, animate: !isStill() });
  }

  remove(): void {
    cancelAnimationFrame(this.#frame);
    this.#packet?.remove();
    this.#packets?.remove();
    if (this.#retry) clearTimeout(this.#retry);
    clearTimeout(this.#fold);
    this.#map.remove();
  }

  #draw(): void {
    const colours = COLOURS[this.#theme];
    this.#map.addSource('lit', { type: 'geojson', data: NOTHING });
    this.#map.addSource('path', { type: 'geojson', data: NO_PATH });
    this.#map.addSource('old-path', { type: 'geojson', data: NO_PATH });
    this.#map.addSource('picks', { type: 'geojson', data: NO_PICKS });
    this.#map.addSource('guide', { type: 'geojson', data: NOTHING });
    const ofSide = [
      'match',
      ['get', 'side'],
      'near',
      colours.near,
      'across',
      colours.across,
      colours.own,
    ];
    const ofKind = (kind: string): unknown[] => ['==', ['get', 'kind'], kind];
    const add = (layer: object): void => {
      this.#map.addLayer(layer as never);
    };
    const circle = { 'circle-color': ofSide, 'circle-stroke-color': colours.plain };
    add({
      id: 'lit-area',
      type: 'fill',
      source: 'lit',
      filter: ofKind('area'),
      paint: { 'fill-color': ofSide, 'fill-opacity': 0.22 },
    });
    add({
      id: 'lit-line',
      type: 'line',
      source: 'lit',
      filter: ofKind('line'),
      paint: {
        'line-color': ofSide,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1, 10, 3],
      },
    });
    add({
      id: 'lit-point',
      type: 'circle',
      source: 'lit',
      filter: ofKind('point'),
      paint: { ...circle, 'circle-radius': 11, 'circle-stroke-width': 3 },
    });
    this.#drawMosaic(add);
    this.#drawMesh(add);
    this.#drawGuide(add);
    this.#drawPath(add);
    this.#update();
  }

  /** What changes with a message's path, its colour and how far the rest steps back, and with heat. */
  #routePaint(): [layer: string, name: string, value: unknown][] {
    const colour = MESSAGE_COLOURS[this.#theme][this.#route?.colour ?? 0];
    const has = ['>=', COLOUR_NOW, 0];
    const dim = this.#route && !this.#route.isAlone ? 0.25 : 1;
    // With one message alone, the links that are not used would only be in its way.
    const idle = this.#route?.isAlone ? 0 : 0.16 * dim;
    const { plain } = COLOURS[this.#theme];
    const ink = this.#theme === 'light' ? '#1a2a26' : '#e6ebe4';
    const colours = MESSAGE_COLOURS[this.#theme].flatMap((one, i) => [i, one]);
    const heat = ['interpolate', ['linear'], BUSY_NOW, ...HEAT.flat()];
    const byHeat = ['case', ['==', ['get', 'kind'], 'companion'], ink, heat];
    const glow = this.#isHeat ? dim : 0;
    const isWarm = this.#isHeat ? ['!=', ['get', 'kind'], 'companion'] : has;
    return [
      [
        'mesh-nodes',
        'circle-color',
        this.#isHeat ? byHeat : ['match', COLOUR_NOW, ...colours, ink],
      ],
      ['mesh-heat', 'circle-color', heat],
      // Warm air shows further than cold.
      // By the state of each also where it is nothing: MapLibre cannot change between the two.
      [
        'mesh-heat',
        'circle-opacity',
        ['interpolate', ['linear'], BUSY_NOW, 0, 0.1 * glow, 0.45, 0.5 * glow],
      ],
      ['mesh-region-area', 'fill-color', colour],
      ['mesh-region-line', 'line-color', colour],
      // In a story the region is the point.
      ['mesh-region-area', 'fill-opacity', this.#route?.isAlone ? 0.18 : 0.1],
      ['mesh-region-line', 'line-opacity', this.#route?.isAlone ? 0.9 : 0.55],
      ['mesh-region-line', 'line-width', this.#route?.isAlone ? 2 : 1],
      ['mesh-route-line', 'line-color', colour],
      ['mesh-route-point', 'circle-color', ['case', IS_MISSED, plain, colour]],
      ['mesh-route-point', 'circle-stroke-color', ['case', IS_MISSED, colour, plain]],
      ['mesh-nodes', 'circle-opacity', ['case', isWarm, dim, 0.6 * dim]],
      ['mesh-nodes', 'circle-stroke-opacity', ['case', IS_CHOSEN, 1, isWarm, dim, 0.6 * dim]],
      [
        'mesh-links',
        'line-opacity',
        ['case', IS_SENDING, this.#route?.isAlone ? 0 : 0.4 * dim, idle],
      ],
      ['mesh-sending', 'circle-opacity', ['case', IS_SENDING, this.#isHeat ? 0 : 0.3 * dim, 0]],
    ];
  }

  /** Small points, larger on hills, over faint links, in the colour of the message each has. */
  #drawMesh(add: (layer: object) => void): void {
    const { plain } = COLOURS[this.#theme];
    const ink = this.#theme === 'light' ? '#1a2a26' : '#e6ebe4';
    const colours = MESSAGE_COLOURS[this.#theme].flatMap((colour, i) => [i, colour]);
    const colour = ['match', COLOUR_NOW, ...colours, ink];
    const byKind = (hill: number, town: number, companion: number): unknown[] => [
      'match',
      ['get', 'kind'],
      'hill',
      hill,
      'companion',
      companion,
      town,
    ];
    const radius = [
      'interpolate',
      ['linear'],
      ['zoom'],
      4,
      byKind(3.5, 2.5, 2),
      10,
      byKind(9, 7, 5),
    ];
    const paint: Record<string, Record<string, unknown>> = {};
    for (const [layer, name, value] of this.#routePaint()) (paint[layer] ??= {})[name] = value;
    const none = { type: 'geojson', data: NO_MESH } as const;
    for (const id of ['mesh-region', 'mesh-links', 'mesh-nodes', 'mesh-route'])
      this.#map.addSource(id, none);
    add({
      id: 'mesh-region-area',
      type: 'fill',
      source: 'mesh-region',
      filter: ['==', ['get', 'kind'], 'area'],
      paint: { ...paint['mesh-region-area'] },
    });
    add({
      id: 'mesh-region-line',
      type: 'line',
      source: 'mesh-region',
      filter: ['==', ['get', 'kind'], 'line'],
      paint: { ...paint['mesh-region-line'] },
    });
    add({
      id: 'mesh-heat',
      type: 'circle',
      source: 'mesh-nodes',
      filter: ['!=', ['get', 'kind'], 'companion'],
      paint: {
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 3, 9, 6, 45, 9, 160],
        'circle-blur': 1,
        ...paint['mesh-heat'],
      },
    });
    add({
      id: 'mesh-links',
      type: 'line',
      source: 'mesh-links',
      paint: { 'line-color': colour, 'line-width': 1, ...paint['mesh-links'] },
    });
    add({
      id: 'mesh-sending',
      type: 'circle',
      source: 'mesh-nodes',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 7, 10, 18],
        'circle-color': colour,
        ...paint['mesh-sending'],
      },
    });
    add({
      id: 'mesh-nodes',
      type: 'circle',
      source: 'mesh-nodes',
      paint: {
        'circle-radius': radius,
        'circle-stroke-color': ['case', IS_CHOSEN, ink, plain],
        'circle-stroke-width': ['case', IS_CHOSEN, 3, 1],
        ...paint['mesh-nodes'],
      },
    });
    add({
      id: 'mesh-route-line',
      type: 'line',
      source: 'mesh-route',
      filter: ['==', ['get', 'kind'], 'link'],
      layout: { 'line-cap': 'round' },
      paint: { 'line-width': 2, ...paint['mesh-route-line'] },
    });
    add({
      id: 'mesh-route-point',
      type: 'circle',
      source: 'mesh-route',
      filter: ['!=', ['get', 'kind'], 'link'],
      paint: {
        // Who sent it, and whom it was for, stand out by their size.
        'circle-radius': ['match', ['get', 'kind'], 'sender', 8, ['receiver', 'missed'], 7, 3.5],
        'circle-stroke-width': ['match', ['get', 'kind'], ['sender', 'receiver', 'missed'], 3, 1],
        ...paint['mesh-route-point'],
      },
    });
    add({
      id: 'mesh-route-name',
      type: 'symbol',
      source: 'mesh-route',
      filter: ['has', 'name'],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': 14,
        // Beside its point where there is room, and never left out.
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
        'text-radial-offset': 0.9,
        'text-allow-overlap': true,
      },
      paint: { 'text-color': ink, 'text-halo-color': plain, 'text-halo-width': 2 },
    });
  }

  /** The guide is a dashed line in ink (MAP-24, MAP-36). */
  #drawGuide(add: (layer: object) => void): void {
    const { plain } = COLOURS[this.#theme];
    const ink = this.#theme === 'light' ? '#1a2a26' : '#e6ebe4';
    add({
      id: 'guide-line',
      type: 'line',
      source: 'guide',
      filter: ['==', ['get', 'kind'], 'line'],
      paint: { 'line-color': ink, 'line-width': 1.5, 'line-dasharray': [3, 2] },
    });
    add({
      id: 'guide-point',
      type: 'circle',
      source: 'guide',
      filter: ['==', ['get', 'kind'], 'point'],
      paint: {
        'circle-color': ink,
        'circle-stroke-color': plain,
        'circle-radius': 5,
        'circle-stroke-width': 2,
      },
    });
  }

  /**
   * Legs whole, a gap dashed and fainter, each with its length; the companion a ring, a hop a small
   * point, the repeater a large one, each named: told apart without colour (MAP-12, MAP-50 to MAP-53).
   */
  #drawPath(add: (layer: object) => void): void {
    const { own, plain } = COLOURS[this.#theme];
    const ink = this.#theme === 'light' ? '#1a2a26' : '#e6ebe4';
    const text = { 'text-color': ink, 'text-halo-color': plain, 'text-halo-width': 1.5 };
    const isLine = (kind: string): unknown[] => ['==', ['get', 'kind'], kind];
    add({
      id: 'old-path',
      type: 'line',
      source: 'old-path',
      filter: ['in', ['get', 'kind'], ['literal', ['leg', 'gap']]],
      paint: { 'line-color': own, 'line-width': 3, 'line-opacity': 0 },
    });
    add({
      id: 'path-leg',
      type: 'line',
      source: 'path',
      filter: isLine('leg'),
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': own, 'line-width': 3 },
    });
    add({
      id: 'path-gap',
      type: 'line',
      source: 'path',
      filter: isLine('gap'),
      paint: { 'line-color': own, 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.6 },
    });
    add({
      id: 'path-km',
      type: 'symbol',
      source: 'path',
      filter: isLine('km'),
      layout: {
        'text-field': ['concat', ['get', 'km'], ' km'],
        'text-font': FONT,
        'text-size': 12,
        'text-optional': true,
      },
      paint: text,
    });
    const isPoint = ['in', ['get', 'kind'], ['literal', ['companion', 'hop', 'repeater']]];
    add({
      id: 'path-point',
      type: 'circle',
      source: 'path',
      filter: isPoint,
      paint: {
        'circle-radius': ['match', ['get', 'kind'], 'companion', 7, 'hop', 5, 9],
        'circle-color': ['match', ['get', 'kind'], 'companion', plain, own],
        'circle-stroke-color': ['match', ['get', 'kind'], 'companion', own, plain],
        'circle-stroke-width': ['match', ['get', 'kind'], 'companion', 3, 2],
        'circle-opacity': ['case', ['get', 'isPlace'], 0.55, 1],
      },
    });
    add({
      id: 'path-name',
      type: 'symbol',
      source: 'path',
      filter: isPoint,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': 12,
        'text-anchor': 'top',
        'text-offset': [0, 1],
        'text-optional': true,
      },
      paint: text,
    });
    add({
      id: 'picks',
      type: 'circle',
      source: 'picks',
      paint: {
        'circle-radius': 6,
        'circle-color': own,
        'circle-stroke-color': plain,
        'circle-stroke-width': 2,
      },
    });
    add({
      id: 'picks-name',
      type: 'symbol',
      source: 'picks',
      layout: {
        'text-field': ['get', 'name'],
        'text-font': FONT,
        'text-size': 12,
        'text-anchor': 'top',
        'text-offset': [0, 0.9],
        'text-optional': true,
      },
      paint: text,
    });
  }

  #update(
    sources: (
      | 'around'
      | 'mosaic'
      | 'lit'
      | 'path'
      | 'picks'
      | 'guide'
      | 'mesh-region'
      | 'mesh-nodes'
      | 'mesh-links'
      | 'mesh-route'
    )[] = [
      'around',
      'mosaic',
      'mesh-region',
      'lit',
      'path',
      'picks',
      'guide',
      'mesh-nodes',
      'mesh-links',
      'mesh-route',
    ],
  ): void {
    const data = {
      around: this.#around,
      mosaic: this.#mosaic,
      lit: this.#lit,
      path: this.#path,
      picks: this.#picks,
      guide: this.#guide,
      'mesh-region': this.#region,
      'mesh-nodes': this.#mesh.nodes,
      'mesh-links': this.#mesh.links,
      'mesh-route': this.#route?.shapes ?? NO_MESH,
    };
    for (const id of sources) {
      void this.#map.getSource<GeoJSONSource>(id)?.setData(data[id]);
    }
  }
}

/**
 * A marker for what moves: MapLibre places the outer element by its `transform`, so only the inner
 * one is animated; scaling the outer would scale where it is placed as well.
 */
function dot(kind: 'packet' | 'ring' | 'blink'): HTMLElement {
  const element = document.createElement('div');
  element.className = kind;
  element.append(document.createElement('span'));
  return element;
}

function target(): HTMLElement {
  const element = document.createElement('div');
  element.className = 'target';
  return element;
}

const RETRY_MS = 15_000;
/** How near a press has to be to a repeater of the simulated mesh, px. */
const PRESS = 14;
/** An old path, or a packet unanswered, fades out in this long (MAP-90, MAP-91). */
const FADE_MS = 1500;
/** How far inside what can be seen a place must be, in px, to count as seen. */
const IN_SIGHT = 40;
/** How long the credit is shown whole (MAP-06). */
const CREDIT_MS = 5000;
/** The first view is never further out (MAP-63). */
const FIRST_ZOOM = 3;
/** A move in view, easing in and out (UI-15). */
const MOVE = { duration: 700 };
/** How fast the map flies, out and in again, to a place found (MAP-23): about 1.5 s. */
const FLY_SPEED = 3;

/** With names in the reader's language where the tiles have it, else in the local one (MAP-05). */
async function styleOf(theme: Theme, language: string): Promise<StyleSpecification> {
  const load = styles[`./${theme}.json`];
  if (!load) throw new Error(`no style ${theme}`);
  const { default: style } = await load();
  const name = JSON.stringify(['get', 'name']);
  const inLanguage = JSON.stringify(['coalesce', ['get', `name_${language}`], ['get', 'name']]);
  const ours = JSON.parse(JSON.stringify(style).replaceAll(name, inLanguage)) as StyleSpecification;
  // What changes colour does so at once, as it answers a press.
  return { ...ours, transition: { duration: 0, delay: 0 } };
}

/** A map that goes round the globe gives longitudes beyond 180. */
function placeOf({ lng, lat }: { lng: number; lat: number }): Place {
  const round = (value: number): number => Math.round(value * 1e5) / 1e5;
  return { lat: round(lat), lon: round(((((lng + 180) % 360) + 360) % 360) - 180) };
}

const isStill = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Also as fitting a large area on a globe is not exact; less on a phone. */
