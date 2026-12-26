// The simulated mesh of `Why regions` on the map (MAP-99): it stands still until the card asks for a
// demo, whose message it plays (MAP-100).
import url from '../../countries/nodes.json?url';
import { regionsAt, type Region, type Site } from '../domain/regions';
import { resolveSettings, type ResolvedSettings } from '../domain/settings';
import type { Bounds, Free, MeshShapes, RegionMap } from '../map/map';
import { boundsOfPlaces } from '../map/path';
import { boundsOf, shapesOf, union } from '../map/shapes';
import type { MadeNodes } from '../sim/nodes';
import { linksOf, routeOf, send, type Happening } from '../sim/run';
import { pathTo, stage } from '../sim/staged';
import { pageTexts } from '../text/pages';
import { demos, type Demo, type Result } from './demo.svelte';
import { loader, say } from './plan.svelte';

/** All that is simulated goes so much faster than the radio, so that how long one takes can be
 *  compared too. */
const PACE = 3;
/** The way of one of many is seen for a while; that of one alone stays, to show how far it came. */
const TRAIL_MS = 2000;
/** The map moves there first. */
const MOVE_MS = 1000;
const TICK_MS = 40;
/** A direct message's whole path is seen this long, and the map is with its sender after so long. */
const WHOLE_MS = 2000;
const THERE_MS = WHOLE_MS + 1200;
/** Of what collides with it: the collision's orange. */
const INTRUDER_HUE = 19;
/** Room for the names over the northernmost and beside, as a part of the whole path's size. */
const NAME_ROOM = 0.15;
/** Where it ended is seen this long before the whole path is again. */
const ENDED_MS = 2000;
/** So much closer than the whole path is it followed, but no closer than the zoom. */
const CLOSER = 0.6;
const CLOSEST_FOLLOWED = 8;
/** The numbers go up in steps, to be read. */
const STEP_MS = 500;
/** No closer than this zoom. */
const CLOSEST = 11;

type Point = MeshShapes['features'][number];

const resultOf = (happenings: readonly Happening[]): Result => ({
  repeated: routeOf(happenings).length,
  airtime: happenings.reduce((sum, one) => sum + (one.kind === 'sent' ? one.ms : 0), 0),
  collisions: happenings.filter(({ kind }) => kind === 'collided').length,
});

/** Each of many messages has a hue far from that of the one before, and none the map's
 *  green or a collision's orange. */
const hueOf = (message: number): number => Math.round(190 + ((message * 0.618) % 1) * 150);

type Single = Exclude<Demo, { kind: 'trip' }>;

const t = pageTexts.whyPage.demo;

const isStill = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** To whom one that is sent goes: only to those that repeat it, or all would be a blur. */
function passedOf(
  happenings: readonly Happening[],
): (one: Happening) => { from: number; to: number }[] {
  const keyOf = (node: number, message: number): string => `${String(node)}/${String(message)}`;
  const passed = Map.groupBy(routeOf(happenings), ({ from, message }) => keyOf(from, message));
  return ({ node, message }) => passed.get(keyOf(node, message)) ?? [];
}

export class Simulation {
  readonly #map: RegionMap;
  readonly #made: MadeNodes;
  /** Who sends, by its place among the nodes. */
  readonly #companion: number;
  /** The path of its direct message. */
  readonly #path: number[];
  readonly #settingsOf: (country: string) => ResolvedSettings;
  /** Who hears whom. */
  readonly #links: { from: number; to: number }[];
  /** What each country is called. */
  readonly #countries: Map<string, string>;
  /** The sender's regions, and the site they are drawn from. */
  readonly #regions: Region[];
  readonly #site: Site;
  #timer: ReturnType<typeof setInterval> | undefined;
  /** What is to be in view. */
  #seen: Bounds;
  /** What of the map is free, as it was last told. */
  #free: Free | null = null;

  /** What it needs is fetched first; the map is touched only when it is then made. */
  static async prepare(country: string): Promise<(map: RegionMap) => Simulation> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`nodes.json: ${String(response.status)}`);
    const made = (await response.json()) as MadeNodes;
    const companion = made.nodes.findIndex(
      (one) => one.kind === 'companion' && one.country === country,
    );
    const [lon, lat] = made.nodes[companion]?.at ?? [];
    if (lon === undefined || lat === undefined) throw new Error(`no companion in ${country}`);
    const site = await loader.siteFor({ lat, lon });
    const regions = regionsAt({ lat, lon }, site) ?? [];
    const files = await Promise.all(loader.index.map(({ id }) => loader.file(id)));
    const friend = files.find(({ id }) => id === country)?.examples.story?.friend;
    if (!friend) throw new Error(`no friend in ${country}`);
    return (map) => new Simulation(map, made, companion, friend.coordinates, files, regions, site);
  }

  private constructor(
    map: RegionMap,
    made: MadeNodes,
    companion: number,
    friend: [number, number],
    files: Awaited<ReturnType<typeof loader.file>>[],
    regions: Region[],
    site: Site,
  ) {
    this.#map = map;
    this.#made = made;
    this.#companion = companion;
    this.#regions = regions;
    this.#site = site;
    this.#countries = new Map(files.map(({ id, names }) => [id, say(names)]));
    const settings = new Map(
      files.map((file) => [file.id, resolveSettings(file, loader.defaults)]),
    );
    this.#settingsOf = (country) => {
      const found = settings.get(country);
      if (!found) throw new Error(`no country ${country}`);
      return found;
    };
    this.#seen = this.#boxOf(made.nodes.map((_, index) => index));
    const links = linksOf(made, this.#settingsOf);
    this.#links = links;
    this.#path = pathTo(made.nodes, links, companion, friend);
    map.showMesh({
      nodes: {
        type: 'FeatureCollection',
        features: made.nodes.map(({ kind, at }, id) => ({
          type: 'Feature',
          id,
          properties: { kind },
          geometry: { type: 'Point', coordinates: at },
        })),
      },
      links: {
        type: 'FeatureCollection',
        features: links.filter(({ from, to }) => from < to).map((link) => this.#line(link)),
      },
    });
    demos.isReady = true;
  }

  stop(): void {
    clearInterval(this.#timer);
    this.#map.showMesh(null);
  }

  /** The whole mesh, or what a demo shows: again when the window is turned. */
  bringIntoView(free: Free): void {
    this.#free = free;
    this.#map.bringIntoView(this.#seen, free, CLOSEST, MOVE_MS);
  }

  play(demo: Demo, free: Free): void {
    clearInterval(this.#timer);
    demos.isOver = false;
    if (demo.kind === 'trip') this.#playTrip(demo.hasRegions, free);
    else this.#playOne(demo, free);
  }

  /** The map goes to all that the message can reach, and then it is sent. */
  #playOne(demo: Single, free: Free): void {
    const { happenings, seen, regions, other } = this.#sceneOf(demo);
    const isScoped = demo.kind === 'reach' && demo.region !== null;
    const shape = regions.length > 0 ? shapesOf(regions, this.#site) : null;
    this.#map.startDemo(shape);
    this.#map.pin(this.#at(this.#companion), t.you);
    const reached = this.#boxOf(seen);
    // All of the region too, but not of a country, whose sea and far islands would show half the globe.
    const area = shape && regions[0]?.zone ? boundsOf(shape) : null;
    this.#seen = area ? union([reached, area]) : reached;
    this.bringIntoView(free);
    // With reduced motion it is shown as it ends (MAP-61).
    if (isStill()) {
      for (const { from, to } of routeOf(happenings)) this.#pass(from, to, 0);
      this.#tell(happenings, isScoped);
      this.#end(other);
      return;
    }
    this.#tell([], isScoped);
    const start = performance.now() + MOVE_MS;
    const passed = passedOf(happenings);
    let next = 0;
    let lastTold = 0;
    this.#timer = setInterval(() => {
      const now = (performance.now() - start) * PACE;
      const before = next;
      for (let one = happenings[next]; one && one.at <= now; one = happenings[++next])
        if (one.kind === 'collided') this.#map.collide(this.#at(one.node));
        else if (one.kind === 'sent')
          for (const { from, to } of passed(one)) this.#pass(from, to, one.ms / PACE);
      if (next === before) return;
      const isOver = next === happenings.length;
      if (isOver || performance.now() - lastTold >= STEP_MS) {
        lastTold = performance.now();
        this.#tell(happenings.slice(0, next), isScoped);
      }
      if (!isOver) return;
      clearInterval(this.#timer);
      this.#end(other);
    }, TICK_MS);
  }

  /** A direct message among those of many: its whole path first, and then the map goes along with it
   *  until it arrives or is lost. */
  #playTrip(hasRegions: boolean, free: Free): void {
    const path = this.#path;
    const [from = 0] = path;
    const { hops, isLost, end, intruder, others } = stage(
      this.#made.nodes,
      this.#links,
      path,
      hasRegions,
    );
    this.#map.startDemo(
      null,
      path.map((node) => this.#at(node)),
    );
    this.#map.pin(this.#at(from), t.you);
    this.#map.pin(this.#at(path.at(-1) ?? from), t.friend);
    const [west, south, east, north] = this.#boxOf(path);
    const beside = (east - west) * NAME_ROOM;
    this.#seen = [west - beside, south, east + beside, north + (north - south) * NAME_ROOM];
    this.bringIntoView(free);
    const tell = (made: number, isOver: boolean): void => {
      const ended = isLost ? 'lost' : 'arrived';
      demos.going = { hops: made, of: path.length - 1, end: isOver ? ended : null };
      demos.isOver = isOver;
    };
    const finish = (): void => {
      const last = hops.at(-1);
      if (isLost && last) this.#map.pin(this.#at(last.to), t.lostHere, true);
      tell(hops.length - (isLost ? 1 : 0), true);
    };
    if (isStill()) {
      for (const one of hops) this.#pass(one.from, one.to, 0, { isFollowed: true });
      finish();
      return;
    }
    const zoom = Math.min(this.#map.zoomFor(this.#seen, free) + CLOSER, CLOSEST_FOLLOWED);
    const follow = (node: number, ms: number): void => {
      this.#map.follow(this.#at(node), this.#free ?? free, zoom, ms);
    };
    tell(0, false);
    const start = performance.now() + THERE_MS;
    // Those of the others that began before it is shown are not seen.
    let next = others.findIndex(({ at }) => at >= -THERE_MS);
    let hop = 0;
    let isThere = false;
    let isOver = false;
    this.#timer = setInterval(() => {
      const now = performance.now() - start;
      if (isOver) {
        if (now < end + ENDED_MS) return;
        clearInterval(this.#timer);
        if (!this.#map.isLeft) this.bringIntoView(this.#free ?? free);
        return;
      }
      if (!isThere && now >= WHOLE_MS - THERE_MS) {
        isThere = true;
        follow(from, THERE_MS - WHOLE_MS);
      }
      for (let one = others[next]; one && one.at <= now; one = others[++next])
        if (one.kind === 'collides') this.#map.collide(this.#at(one.node));
        else if (one.kind === 'sends')
          this.#map.spread(this.#at(one.node), hueOf(one.message), one.ms);
        else this.#pass(one.from, one.to, one.ms, { message: one.message });
      for (let one = hops[hop]; one && one.at <= now; one = hops[++hop]) {
        this.#pass(one.from, one.to, one.ms, { isFollowed: true });
        follow(one.to, one.ms);
        if (hop > 0) tell(hop, false);
        if (intruder?.at === one.at)
          this.#pass(intruder.from, intruder.to, intruder.ms, { isIntruder: true });
      }
      if (now < end) return;
      isOver = true;
      finish();
    }, TICK_MS);
  }

  /** A packet goes to one that repeats it. One of many has a hue of its own, and its way fades. */
  #pass(
    from: number,
    to: number,
    ms: number,
    {
      message,
      isFollowed = false,
      isIntruder = false,
    }: { message?: number; isFollowed?: boolean; isIntruder?: boolean } = {},
  ): void {
    this.#map.sendPacket({
      ...{ from: this.#at(from), to: this.#at(to), ms, isFollowed },
      hue: isIntruder ? INTRUDER_HUE : message === undefined ? null : hueOf(message),
      trailMs: message === undefined ? Infinity : TRAIL_MS,
    });
  }

  /** What a demo sends, to which regions, and the nodes that are to be in view. */
  #sceneOf(demo: Single): {
    happenings: Happening[];
    seen: number[];
    regions: Region[];
    /** What the other button of a pair sends. */
    other: (() => Happening[]) | null;
  } {
    const from = this.#companion;
    const name = demo.kind === 'reach' ? demo.region : null;
    const message = [{ from, region: name }];
    const widest = send(this.#made, this.#settingsOf, message, name !== null);
    const limited = (): Happening[] => send(this.#made, this.#settingsOf, message, true);
    const isLimited = demo.kind === 'limit' && demo.isLimited;
    return {
      happenings: isLimited ? limited() : widest,
      other: demo.kind !== 'limit' ? null : isLimited ? () => widest : limited,
      // The two of a pair are seen in the same view, so that they can be compared.
      seen: [from, ...routeOf(widest).map(({ to }) => to)],
      regions: this.#regions.filter((one) => one.name === name),
    };
  }

  /** On the card: how it goes so far. */
  #tell(happenings: readonly Happening[], isScoped: boolean): void {
    demos.result = resultOf(happenings);
    demos.other = null;
    const countryOf = (index: number): string => this.#made.nodes[index]?.country ?? '';
    // Near a border repeaters carry the other side's region as well: no news of one with a region.
    const abroad = new Set(isScoped ? [] : routeOf(happenings).map(({ to }) => countryOf(to)));
    abroad.delete(countryOf(this.#companion));
    demos.abroad = [...abroad].map((id) => this.#countries.get(id) ?? id);
  }

  #end(other: (() => Happening[]) | null): void {
    demos.other = other && resultOf(other());
    demos.isOver = true;
  }

  #line({ from, to }: { from: number; to: number }): Point {
    return {
      type: 'Feature',
      id: 0,
      properties: { kind: 'link' },
      geometry: { type: 'LineString', coordinates: [this.#at(from), this.#at(to)] },
    };
  }

  #at(index: number): [number, number] {
    return this.#made.nodes[index]?.at ?? [0, 0];
  }

  #boxOf(nodes: readonly number[]): Bounds {
    const places = nodes.map((index) => {
      const [lon, lat] = this.#at(index);
      return { lat, lon };
    });
    return boundsOfPlaces(places) ?? [0, 0, 0, 0];
  }
}
