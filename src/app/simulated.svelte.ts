// The simulated mesh of `Why regions` on the map (MAP-99): its nodes fetched, set up as each
// country's settings say, run, and drawn, with what came of its messages for the log.
import url from '../../countries/nodes.json?url';
import { kmToPoint, type Place } from '../domain/geo';
import { regionsAt } from '../domain/regions';
import { resolveSettings, type ResolvedSettings } from '../domain/settings';
import type { Bounds, MeshShapes, RegionMap } from '../map/map';
import { MESSAGE_COLOURS } from '../map/packets';
import { boundsOfPlaces } from '../map/path';
import { boundsOf, shapesOf } from '../map/shapes';
import { withGap, type MadeNodes, type MadeStory } from '../sim/nodes';
import {
  pathOf,
  Run,
  STORY_SEED,
  toldAlone,
  type Load,
  type Message,
  type Shown,
} from '../sim/run';
import { loader, say } from './plan.svelte';

/** A message in the log. */
export interface Logged {
  id: number;
  /** The same for all of a conversation, which is one row. */
  thread: number;
  type: Message['type'];
  isDirect: boolean;
  /** The places its sender is near, and whom it is for, unless a channel. */
  from: string;
  to: string | null;
  /** The region it is sent to, or none. */
  region: string | null;
  /** Its place in the colours. */
  colour: number;
  /** How many repeaters passed it on. */
  repeated: number;
  hops: number;
  lost: number;
  isOver: boolean;
}

/** One of a conversation. */
export interface Step extends Logged {
  /** From the one that was written to first. */
  isBack: boolean;
  attempt: number;
  hasArrived: boolean;
  isAcked: boolean;
}

/** The chosen one, in full. */
export interface Detail extends Logged {
  /** The region's name in words, once its areas have come. */
  regionName: string | null;
  /** How far apart the two are, or null for a channel. */
  km: number | null;
  /** Of one between two companions: all that went between them, the first first, itself among them. */
  steps: Step[];
  /** In a row, the sender first, with the hash each repeater puts in the path. */
  path: { index: number; name: string; hash: string | null }[];
}

/** A repeater that was pressed (MAP-101). */
export interface Pressed extends Load {
  index: number;
  name: string;
  isHill: boolean;
  /** Of the ground, m. */
  height: number;
  /** How many repeaters it hears. */
  neighbours: number;
  /** Percent, of the country's setting. */
  dutyCycle: number;
}

/** How often how busy the air is is looked at, ms. */
const AIR_MS = 1000;
/** How a story's message is told. */
export interface Telling {
  /** A repeater that has no regions, or had none and now has them: it is named. */
  gap?: number | null;
  mended?: number | null;
  /** Packets are drawn only between these. */
  near?: readonly number[] | null;
}

/** How often it goes on, ms. */
const TICK_MS = 50;
/** How long a message's colour stays when nobody passes it on any more, ms. */
const STAYS_MS = 3000;

const keyOf = ({ id }: Message, from: number, to: number): string =>
  [id, from, to].map(String).join(' ');

export class Simulation {
  log = $state.raw<Logged[]>([]);
  /** Whether it is set up with regions, as the site does it, or as before they were used. */
  hasRegions = $state.raw(false);
  /** The message whose path is shown. */
  chosen = $state.raw<number | null>(null);
  detail = $state.raw<Detail | null>(null);
  /** What to look at of it: its region, once its areas have come, or both its ends and its path. */
  frame = $state.raw<Bounds | null>(null);
  isRunning = $state.raw(false);
  /** How busy the air is at the repeaters on average; null before it is known. */
  busy = $state.raw<number | null>(null);
  /** Whether the map shows that rather than messages. */
  isHeat = $state.raw(false);
  repeater = $state.raw<Pressed | null>(null);
  readonly bounds: Bounds;
  readonly #made: MadeNodes;
  readonly #map: RegionMap;
  readonly #settingsOf: (country: string) => ResolvedSettings;
  /** The same for both setups, so that they can be compared. */
  readonly #seed = Math.floor(Math.random() * 2 ** 31);
  #run: Run;
  readonly #linksOf: number[][];
  /** Of each conversation, or message to a channel, by its thread. */
  #colours: (number | undefined)[] = [];
  /** The message each node was last lit for. */
  readonly #has: (number | null)[];
  #timer: ReturnType<typeof setInterval> | undefined;
  /** Each to take a message's colour away. */
  #fades: ReturnType<typeof setTimeout>[] = [];
  /** How much of the chosen message's path is drawn. */
  #drawn = 0;
  #regionName: string | null = null;
  /** While a story is told: its one message, and what its sender is called. */
  #story: { message: Message; sender: string; end: number | null } | null = null;
  /** A repeater without its regions, in the story. */
  #gap: number | null = null;
  #mended: number | null = null;
  #near: readonly number[] | null = null;
  /** What is written at the far end of a path, in the story. */
  #endName = '';
  /** How fast time goes: 1 is the radio's own, 0 stands still. */
  pace = 1;
  /** Nothing goes on, not the clock either. */
  isPaused = false;
  /** Real time gone by, but for pauses, ms. */
  clock = 0;
  /** Called as time goes. */
  onTick: (() => void) | null = null;
  /** When the air was last looked at, and what the map was last told. */
  #airAt = 0;
  #told: number[] = [];

  static async make(map: RegionMap): Promise<Simulation> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`nodes.json: ${String(response.status)}`);
    const made = (await response.json()) as MadeNodes;
    const ids = loader.index
      .map(({ id }) => id)
      .filter((id) => made.nodes.some(({ country }) => country === id));
    const settings = await Promise.all(
      ids.map(async (id) => [id, resolveSettings(await loader.file(id), loader.defaults)] as const),
    );
    return new Simulation(map, made, Object.fromEntries(settings));
  }

  private constructor(
    map: RegionMap,
    made: MadeNodes,
    settings: Partial<Record<string, ResolvedSettings>>,
  ) {
    this.#map = map;
    this.#made = made;
    this.#linksOf = made.nodes.map(() => []);
    this.#has = made.nodes.map(() => null);
    this.#settingsOf = (country) => {
      const found = settings[country];
      if (!found) throw new Error(`no country ${country}`);
      return found;
    };
    this.#run = this.#newRun(this.hasRegions, false);
    this.#run.links.forEach(({ from, to }, link) => {
      for (const end of [from, to]) this.#linksOf[end]?.push(link);
    });
    const lons = made.nodes.map(({ at: [lon] }) => lon);
    const lats = made.nodes.map(({ at: [, lat] }) => lat);
    this.bounds = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
    this.#show();
  }

  start(): void {
    this.isRunning = true;
    let last = performance.now();
    this.#timer = setInterval(() => {
      const now = performance.now();
      // A page that was away does not catch up.
      const gone = Math.min(now - last, 4 * TICK_MS);
      last = now;
      if (this.isPaused) return;
      this.clock += gone;
      // Standing still, not even what is due now happens.
      if (this.pace > 0) this.advance(gone * this.pace);
      this.onTick?.();
      if (now - this.#airAt < AIR_MS) return;
      this.#airAt = now;
      this.#lookAtAir();
    }, TICK_MS);
  }

  advance(ms: number): void {
    this.#run.advance(ms);
    this.#tell();
  }

  stop(): void {
    clearInterval(this.#timer);
    for (const fade of this.#fades) clearTimeout(fade);
    this.#map.showHeat(false);
    this.#map.showMesh(null);
  }

  /** Starts afresh with nobody sending but one companion, whose message is shown (UI-90). */
  tell(
    from: number,
    region: string | null,
    sender: string,
    { gap = null, mended = null, near = null }: Telling = {},
  ): Message {
    this.pace = 0;
    this.#gap = gap;
    this.#mended = mended;
    this.#near = near;
    this.#afresh(region !== null, true);
    const message = this.#run.say(from, region);
    this.#story = { message, sender, end: null };
    this.choose(message.id);
    return message;
  }

  /** Of the story's message, only the path to one that passed it on, which is named. */
  showPathTo(end: number, name: string): void {
    if (!this.#story) return;
    this.#endName = name;
    this.#story.end = end;
    this.#drawn = 0;
    this.#drawRoute();
  }

  countryOf(index: number): string {
    return this.#made.nodes[index]?.country ?? '';
  }

  nameOf(index: number): string {
    return this.#nameOf(index);
  }

  scopesOf(index: number): readonly string[] {
    return this.#made.nodes[index]?.scopes ?? [];
  }

  /** How many repeaters carry a region. */
  carriersOf(region: string): number {
    return this.#made.nodes.filter(
      ({ kind, regions }) => kind !== 'companion' && regions.includes(region),
    ).length;
  }

  /** The mesh as it runs by itself again. */
  letRun(): void {
    this.onTick = null;
    this.pace = 1;
    if (!this.#story) return;
    this.choose(this.#story.message.id);
    this.#story = null;
    this.#gap = null;
    this.#mended = null;
    this.#near = null;
    this.#afresh(this.hasRegions, false);
  }

  /** How many repeaters pass a companion's message on, when nobody else sends. */
  countOf(from: number, region: string | null): number {
    return toldAlone(this.#made, this.#settingsOf, from, region).length;
  }

  get stories(): readonly MadeStory[] {
    return this.#made.stories;
  }

  /** The box round some nodes. */
  boxOf(nodes: readonly number[]): Bounds {
    const places = nodes.map((index) => {
      const [lon, lat] = this.#at(index);
      return { lat, lon };
    });
    return boundsOfPlaces(places) ?? this.bounds;
  }

  hearersOf(index: number): readonly number[] {
    return this.#run.hearersOf(index);
  }

  placeOf(index: number): Place {
    const [lon, lat] = this.#at(index);
    return { lat, lon };
  }

  /** Starts afresh in the other setup. */
  setRegions(hasRegions: boolean): void {
    this.hasRegions = hasRegions;
    this.#afresh(hasRegions, false);
  }

  #afresh(hasRegions: boolean, isQuiet: boolean): void {
    for (const fade of this.#fades.splice(0)) clearTimeout(fade);
    this.#has.fill(null);
    this.chosen = null;
    this.frame = null;
    this.#colours = [];
    this.#run = this.#newRun(hasRegions, isQuiet);
    this.#show();
    this.#tell();
    this.busy = null;
    this.#told = [];
    // The map has forgotten it, the reader has not.
    if (this.repeater) this.#map.setMesh('nodes', this.repeater.index, { isChosen: true });
  }

  /** Shows how busy the air is on the map, or messages again. */
  setHeat(isHeat: boolean): void {
    this.isHeat = isHeat;
    this.#lookAtAir();
    this.#map.showHeat(isHeat);
  }

  /** Shows how a repeater's air is; the same again, or null, lets go. */
  press(index: number | null): void {
    const last = this.repeater?.index;
    if (last !== undefined) this.#map.setMesh('nodes', last, { isChosen: false });
    this.repeater = index === null || index === last ? null : this.#pressed(index);
    if (this.repeater) this.#map.setMesh('nodes', this.repeater.index, { isChosen: true });
  }

  #pressed(index: number): Pressed | null {
    const node = this.#made.nodes[index];
    if (!node) return null;
    const { name, kind, height, country } = node;
    return {
      ...{ index, name, height, isHill: kind === 'hill', ...this.#run.loadOf(index) },
      neighbours: this.#run.links.filter(
        ({ from, to }) =>
          (from === index && this.#isRepeater(to)) || (to === index && this.#isRepeater(from)),
      ).length,
      dutyCycle: this.#settingsOf(country).dutyCycle.value,
    };
  }

  #isRepeater(index: number): boolean {
    return this.#made.nodes[index]?.kind !== 'companion';
  }

  #lookAtAir(): void {
    const all = this.#made.nodes.flatMap((_, index) => {
      if (!this.#isRepeater(index)) return [];
      // In whole percent, so that the map is told only of what can be seen.
      const busy = Math.round(this.#run.loadOf(index).busy * 100) / 100;
      if (this.isHeat && this.#told[index] !== busy) {
        this.#told[index] = busy;
        this.#map.setMesh('nodes', index, { busy });
      }
      return [busy];
    });
    this.busy = all.reduce((sum, busy) => sum + busy, 0) / all.length;
    if (this.repeater) this.repeater = this.#pressed(this.repeater.index);
  }

  /** Shows the path a message took; the same again lets go. */
  choose(id: number): void {
    this.press(null);
    this.chosen = this.chosen === id ? null : id;
    this.#drawn = 0;
    this.#regionName = null;
    this.#detail();
    this.#map.showRegion(null);
    if (this.chosen === null) this.#map.showRoute(null);
    else this.#drawRoute();
    this.#showRegion().catch(reportError);
  }

  /** The chosen message's region, whose areas are fetched when they are first needed. */
  async #showRegion(): Promise<void> {
    const { chosen } = this;
    const message = this.#run.messages.find(({ id }) => id === chosen);
    if (!message?.region) {
      this.frame = message && message.to !== null ? this.#boundsOf(message) : null;
      return;
    }
    const [lon, lat] = this.#at(message.from);
    const site = await loader.siteFor({ lat, lon });
    // Another was pressed meanwhile, or the other setup chosen.
    if (this.chosen !== chosen || !this.#run.messages.includes(message)) return;
    const regions = regionsAt({ lat, lon }, site) ?? [];
    const found = regions.filter(({ name }) => name === message.region);
    const region = shapesOf(found, site);
    this.#regionName = found[0] ? say(found[0].title) : null;
    this.frame = boundsOf(region);
    this.#map.showRegion(region);
  }

  /** Of both ends and the path between them. */
  #boundsOf(message: Message): Bounds | null {
    const { from, to } = message;
    const nodes = [from, ...(to === null ? [] : [to]), ...pathOf(message)];
    return boundsOfPlaces(
      nodes.map((index) => {
        const [lon, lat] = this.#at(index);
        return { lat, lon };
      }),
    );
  }

  #newRun(hasRegions: boolean, isQuiet: boolean, shown = this.#onMap()): Run {
    const seed = isQuiet ? STORY_SEED : this.#seed;
    const made = this.#gap === null ? this.#made : withGap(this.#made, this.#gap);
    return new Run(made, this.#settingsOf, shown, { seed, hasRegions, isQuiet });
  }

  /** What the map is told of a run. */
  #onMap(): Shown {
    const map = this.#map;
    return {
      node: (index, message, isSending) => {
        this.#has[index] = message.id;
        const state = {
          colour: this.#colourOf(message),
          ...(isSending !== undefined && { isSending }),
        };
        map.setMesh('nodes', index, state);
        if (isSending === undefined) return;
        for (const link of this.#linksOf[index] ?? [])
          map.setMesh('links', link, { colour: isSending ? state.colour : -1, isSending });
      },
      packet: (message, from, to, ms) => {
        if (this.#near && !(this.#near.includes(from) && this.#near.includes(to))) return;
        const key = keyOf(message, from, to);
        map.sendPacket({
          key,
          from: this.#at(from),
          to: this.#at(to),
          ms,
          colour: this.#colourOf(message),
        });
      },
      lost: (message, from, to) => {
        map.losePacket(keyOf(message, from, to));
      },
      over: ({ id }) => {
        this.#fades.push(
          setTimeout(() => {
            this.#unlight(id);
          }, STAYS_MS),
        );
      },
    };
  }

  #show(): void {
    this.#map.showMesh({
      nodes: {
        type: 'FeatureCollection',
        features: this.#made.nodes.map(({ kind, at: coordinates }, id) => ({
          type: 'Feature',
          id,
          properties: { kind },
          geometry: { type: 'Point', coordinates },
        })),
      },
      links: this.#lines(this.#run.links),
    });
  }

  #at(index: number): [number, number] {
    return this.#made.nodes[index]?.at ?? [0, 0];
  }

  #lines(links: readonly { from: number; to: number }[]): MeshShapes {
    return {
      type: 'FeatureCollection',
      features: links.map(({ from, to }, id) => ({
        type: 'Feature',
        id,
        properties: { kind: 'link' },
        geometry: { type: 'LineString', coordinates: [this.#at(from), this.#at(to)] },
      })),
    };
  }

  /** Nodes that have had another message since keep that one's colour. */
  #unlight(id: number): void {
    this.#has.forEach((has, index) => {
      if (has !== id) return;
      this.#has[index] = null;
      this.#map.setMesh('nodes', index, { colour: -1 });
    });
  }

  /** One for all of a conversation, and none that another under way has, while there are enough. */
  #colourOf({ thread }: Message): number {
    const known = this.#colours[thread];
    if (known !== undefined) return known;
    const { messages } = this.#run;
    const taken = messages
      .filter((one) => !this.#isOver(one))
      .map((one) => this.#colours[one.thread]);
    const all = MESSAGE_COLOURS.light.map((_, i) => (thread + i) % MESSAGE_COLOURS.light.length);
    const colour = all.find((one) => !taken.includes(one)) ?? thread % all.length;
    this.#colours[thread] = colour;
    return colour;
  }

  /** Nobody passes it on, and no more of its conversation comes. */
  #isOver({ thread, isOver }: Message): boolean {
    return isOver && !this.#run.isTalking(thread);
  }

  #nameOf(index: number): string {
    return this.#made.nodes[index]?.name ?? '';
  }

  /** A message to a channel, or a conversation as one, its newest packet first. */
  #row(packets: Message[]): Logged {
    const text = packets.find(({ type }) => type === 'text') ?? packets[0];
    const first = packets.at(-1);
    if (!text || !first) throw new Error('no packets');
    return {
      ...this.#logged(text),
      from: this.#nameOf(first.from),
      to: first.to === null ? null : this.#nameOf(first.to),
      repeated: packets.reduce((sum, one) => sum + this.#logged(one).repeated, 0),
      hops: Math.max(...packets.map(({ hops }) => hops)),
      isOver: packets.every((one) => this.#isOver(one)),
    };
  }

  #logged(message: Message): Logged {
    const { id, thread, type, isDirect, from, to, region, route, hops, lost, isOver } = message;
    return {
      id,
      thread,
      type,
      isDirect,
      from: this.#nameOf(from),
      to: to === null ? null : this.#nameOf(to),
      region,
      colour: this.#colourOf(message),
      repeated: route.filter((one) => one.to !== to).length,
      hops,
      lost,
      isOver,
    };
  }

  #kmBetween(a: number, b: number): number {
    const [lon, lat] = this.#at(a);
    return kmToPoint({ lat, lon }, this.#at(b));
  }

  #detail(): void {
    const message = this.#run.messages.find(({ id }) => id === this.chosen);
    const talk =
      message && message.to !== null
        ? this.#run.messages.filter(({ thread }) => thread === message.thread).toReversed()
        : [];
    const detail = message
      ? {
          ...this.#logged(message),
          regionName: this.#regionName,
          km: message.to === null ? null : this.#kmBetween(message.from, message.to),
          steps: talk.map((one) => ({
            ...this.#logged(one),
            isBack: one.from !== talk[0]?.from,
            attempt: one.attempt,
            isAcked: one.isAcked,
            hasArrived: one.route.some(({ to }) => to === one.to),
          })),
          path: pathOf(message).map((index) => {
            const { key = '', kind } = this.#made.nodes[index] ?? {};
            return {
              index,
              name: this.#nameOf(index),
              hash: kind === 'companion' ? null : key.slice(0, 2 * message.hashBytes),
            };
          }),
        }
      : null;
    if (JSON.stringify(detail) !== JSON.stringify(this.detail)) this.detail = detail;
  }

  #tell(): void {
    const { messages } = this.#run;
    const threads = Map.groupBy(messages, ({ thread }) => thread);
    const log = [...threads.values()]
      .map((packets) => this.#row(packets))
      .sort((a, b) => b.thread - a.thread);
    if (JSON.stringify(log) !== JSON.stringify(this.log)) this.log = log;
    // One no longer kept has no path to show.
    if (this.chosen !== null && !messages.some(({ id }) => id === this.chosen))
      this.choose(this.chosen);
    this.#detail();
    this.#drawRoute();
  }

  /** A node's name on the map; the story has its own for who sends and for the far end. */
  #calledInRoute(index: number, kind: string): string {
    if (this.#story && kind === 'sender') return this.#story.sender;
    return this.#story?.end === index ? this.#endName : this.#nameOf(index);
  }

  /** The chosen message's path, again as it grows. */
  #drawRoute(): void {
    const message = this.#run.messages.find(({ id }) => id === this.chosen);
    // The sender alone is drawn too.
    if (!message || message.route.length + 1 === this.#drawn) return;
    this.#drawn = message.route.length + 1;
    // A direct one's path is seen whole as it grows.
    if (message.isDirect) this.frame = this.#boundsOf(message);
    const point = (
      index: number,
      kind: 'sender' | 'receiver' | 'missed' | 'town',
    ): MeshShapes['features'][number] => ({
      type: 'Feature',
      id: this.#run.links.length + index,
      properties: {
        kind,
        ...(kind !== 'town' && {
          name: this.#calledInRoute(index, kind),
        }),
      },
      geometry: { type: 'Point', coordinates: this.#at(index) },
    });
    const end = this.#story?.end ?? null;
    const chain = end === null ? null : pathOf({ ...message, to: end });
    const near = this.#near;
    const route = message.route.filter(
      ({ from, to }) =>
        (!chain || chain.includes(to)) && (!near || (near.includes(from) && near.includes(to))),
    );
    const { type, features } = this.#lines(route);
    this.#map.showRoute({
      isAlone: this.#story !== null,
      colour: this.#colourOf(message),
      shapes: {
        type,
        features: [
          ...features,
          ...route
            .filter(({ to }) => to !== message.to)
            .map(({ to }) => point(to, to === end ? 'receiver' : 'town')),
          // Whom it is for is marked also where it has not come, as a ring.
          ...(message.to === null
            ? []
            : [
                point(
                  message.to,
                  message.route.some(({ to }) => to === message.to) ? 'receiver' : 'missed',
                ),
              ]),
          ...(this.#gap === null ? [] : [point(this.#gap, 'missed')]),
          ...(this.#mended === null ? [] : [point(this.#mended, 'receiver')]),
          point(message.from, 'sender'),
        ],
      },
    });
  }
}
