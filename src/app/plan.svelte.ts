// What the user is doing: the plan for one device, and where in it they are.
import index from '../../countries/index.json';
import defaults from '../../countries/defaults.json';
import type { Country, IndexEntry, ListedPlace, Text } from '../domain/country';
import { kmToBox, nearestOn, type Place, type Position } from '../domain/geo';
import { placeName, repeaterName, suggestPart } from '../domain/names';
import {
  limitSettings,
  locate,
  regionsAt,
  type Limits,
  type Location,
  type Site,
} from '../domain/regions';
import { resolveSettings, type Changed } from '../domain/settings';
import { en } from '../text/en';
import { Loader, type Source } from './load';

/** `find` is where there is no place yet. */
export type Step =
  | 'start'
  | 'find'
  | 'place'
  | 'name'
  | 'regions'
  | 'send'
  | 'channels'
  | 'connect'
  | 'pick'
  | 'review';
export type Task = 'repeater' | 'existing' | 'companion';
/** The steps of a task, in the row at the top. */
export const STEPS = {
  repeater: ['place', 'name', 'regions', 'send'],
  existing: ['connect', 'pick', 'review', 'send'],
  companion: [],
} as const satisfies Record<Task, readonly Step[]>;
/** Steps that are nothing without a place. */
const PLACED: readonly Step[] = ['place', 'name', 'regions', 'channels'];

const urls = import.meta.glob<string>(
  [
    '../../countries/*.json',
    '!../../countries/country.schema.json',
    '../../countries/*/{areas,zones,places}*.json',
  ],
  {
    eager: true,
    query: '?url',
    import: 'default',
  },
);
const byPath = new Map(
  Object.entries(urls).map(([path, url]) => [path.replace('../../countries/', ''), url]),
);
/** Where a country's file is, for whoever wants to read it whole (UI-92). */
export const fileUrlOf = (path: string): string => byPath.get(path) ?? '';
const source: Source = {
  paths: [...byPath.keys()],
  read: async (path) => {
    const response = await fetch(byPath.get(path) ?? path);
    if (!response.ok) throw new Error(`${path}: ${String(response.status)}`);
    return response.json() as Promise<unknown>;
  },
};

/** A test country, as LabLand, only where the address asks for it (CTRY-32). */
const isLab = typeof location !== 'undefined' && new URLSearchParams(location.search).has('lab');
const countries = (index as unknown as IndexEntry[]).filter(({ lab }) => !lab || isLab);
export const loader = new Loader(source, countries, defaults);
export const texts = en;
/** The countries the site covers, in a sentence (CTRY-30). */
export const supported = texts.list(loader.index.map(({ names }) => names.en));

/** A text in the page's language, English where it has none. */
export const say = (text: Text | string): string =>
  typeof text === 'string' ? text : (text[document.documentElement.lang] ?? text.en);

/** A place's name, in words. */
export const sayPlace = (location: Location): string => placeName(location).map(say).join(', ');

interface Needed {
  site: Site;
  places: ListedPlace[];
  limits: Limits;
}

const NO_SITE: Site = { countries: [], airports: [], defaults };

/** `Why regions`, `About` and `Countries`, over the configurator (UI-23). */
export const PAGES = ['why', 'about', 'countries'] as const;
export type Page = (typeof PAGES)[number];

class Plan {
  step = $state<Step>('start');
  page = $state<Page | null>(null);

  /** The address with a page and what it shows, or none, and nothing of the page before (UI-23, UI-92). */
  urlOf(
    page: Page | null,
    shown: { country?: string; tab?: string; level?: string; region?: string } = {},
  ): string {
    const url = new URL(location.href);
    for (const key of ['p', 'country', 'tab', 'level', 'region']) url.searchParams.delete(key);
    for (const [key, value] of Object.entries({ ...(page && { p: page }), ...shown }))
      url.searchParams.set(key, value);
    return url.href;
  }

  /** Opens a page over the configurator, with its own entry in the history (UI-23). */
  openPage(page: Page): void {
    if (this.page === page) return;
    history.pushState({ step: this.step, page }, '', this.urlOf(page));
    this.page = page;
  }
  /** The regions of a country are explored on the map, whose card is small (UI-93). */
  isExploring = $state(false);
  task = $state<Task>('repeater');
  /** Channels with their regions (CHAN-43). */
  channelRegions = $state(true);
  /** Which of `COPY_FOR` the copied commands are made for (CMD-09). */
  copyFor = $state(0);
  place = $state.raw<Place | null>(null);
  limits = $state.raw<Limits>({});
  changed = $state.raw<Changed>({});
  /** What the user typed; null is the suggestion (CTRY-54). */
  typed = $state<string | null>(null);
  ownerInfo = $state('');
  adminPassword = $state('');
  /** None is to be set (USB-02). */
  noPassword = $state(false);
  custom = $state.raw<string[]>([]);
  /** Picking a place on the map (MAP-21). */
  isPicking = $state(false);
  isRefused = $state(false);
  /** A refused place, and where the nearest country begins, once it is loaded (MAP-24). */
  refusedAt = $state.raw<Place | null>(null);
  nearestEdge = $state.raw<Position | null>(null);
  /** The km of the limit being changed, while its field is in use (MAP-36). */
  reach = $state<number | null>(null);
  /** A screen that needs the room asks for a phone's sheet raised (the console, UI-80). */
  isTall = $state(false);
  /** The Regions tab of a running repeater is shown: the map follows MAP-30 as the step does. */
  isListing = $state(false);
  /** Then the map does not move to it (MAP-23). */
  wasPutByHand = $state(false);
  /** The region that is lit in the list and on the map (MAP-31). */
  chosen = $state<string | null>(null);

  site = $state.raw<Site>(NO_SITE);
  /** All countries, once they were needed to be drawn; before that, those of the place. */
  #all = $state.raw<Country[] | null>(null);
  readonly everywhere = $derived(this.#all ?? this.site.countries);
  readonly hasEverywhere = $derived(this.#all !== null);
  places = $state.raw<ListedPlace[]>([]);
  /** What the site was loaded for: another place is not worked out by it (ZONE-68). */
  #loaded = $state.raw<Place | null>(null);
  #loadedLimits = $state.raw<Limits>({});
  loading = $state(false);
  failed = $state(false);
  #loads = 0;

  readonly location = $derived(
    this.place && this.place === this.#loaded ? locate(this.place, this.site) : null,
  );
  /** The site was loaded for these limits too: until then there is no answer (ZONE-68). */
  readonly isReady = $derived(this.location !== null && this.limits === this.#loadedLimits);
  readonly regions = $derived(
    this.place && this.isReady ? (regionsAt(this.place, this.site, this.limits) ?? []) : [],
  );
  readonly limitSettings = $derived(
    this.place && this.location ? limitSettings(this.place, this.site, this.limits) : [],
  );
  readonly settings = $derived(
    this.location ? resolveSettings(this.location.country.file, defaults, this.changed) : null,
  );
  readonly suggestion = $derived(
    this.place && this.location
      ? suggestPart(this.place, this.location, this.places, defaults)
      : '',
  );
  readonly part = $derived(this.typed ?? this.suggestion);
  readonly name = $derived(
    this.place && this.location ? repeaterName(this.part, this.place, this.location) : null,
  );

  /** Puts the place, if a country has it (MAP-24). */
  async put(place: Place): Promise<boolean> {
    const wasPicking = this.isPicking;
    const hadPlace = this.place !== null;
    this.isRefused = false;
    const needed = await this.#get(place);
    if (!needed) return false;
    if (!locate(place, needed.site)) {
      this.isRefused = true;
      this.refusedAt = place;
      void this.#findEdge(place);
      return false;
    }
    this.wasPutByHand = wasPicking;
    this.chosen = null;
    this.isPicking = wasPicking && hadPlace;
    this.place = place;
    this.#use(place, needed);
    return true;
  }

  /** Again, as the limits have changed, or as it failed. */
  async load(): Promise<void> {
    const { place } = this;
    const needed = place && (await this.#get(place));
    if (needed) this.#use(place, needed);
  }

  #use(place: Place, { site, places, limits }: Needed): void {
    this.site = site;
    this.places = places;
    this.#loaded = place;
    this.#loadedLimits = limits;
  }

  /** What a place needs, with its names; null if it did not come, or another was asked for since. */
  async #get(place: Place): Promise<Needed | null> {
    const mine = ++this.#loads;
    const { limits } = this;
    this.loading = true;
    this.failed = false;
    try {
      const site = await loader.siteFor(place, limits);
      const here = locate(place, site)?.country.file.id;
      if (!here) return mine === this.#loads ? { site, places: [], limits } : null;
      const ids = site.countries.map(({ file }) => file.id);
      const [named, places] = await Promise.all([loader.siteOf(ids, [here]), loader.places(here)]);
      return mine === this.#loads ? { site: named, places, limits } : null;
    } catch {
      if (mine === this.#loads) this.failed = true;
      return null;
    } finally {
      if (mine === this.#loads) this.loading = false;
    }
  }

  /** Only the country nearest by its box is loaded for it, not all of them. */
  async #findEdge(place: Place): Promise<void> {
    this.nearestEdge = null;
    const [nearest] = [...loader.index].sort(
      (a, b) => kmToBox(place, a.box) - kmToBox(place, b.box),
    );
    if (!nearest) return;
    try {
      const { countries } = await loader.siteOf([nearest.id]);
      const [country] = countries;
      if (country && this.refusedAt === place)
        this.nearestEdge = nearestOn(place, country.territory);
    } catch {
      // The countries are framed without it.
    }
  }

  async loadEverywhere(): Promise<void> {
    if (this.#all) return;
    try {
      const { countries } = await loader.siteOf(loader.index.map(({ id }) => id));
      this.#all = countries;
    } catch {
      // Those of the place are drawn, and the next time they are asked for again.
    }
  }

  async setLimits(limits: Limits): Promise<void> {
    this.limits = limits;
    await this.load();
  }

  /**
   * From the switch (UI-20). A new repeater starts from its search, with nothing of the companion's;
   * a companion goes with the place to its channels.
   */
  chooseTask(task: Task): void {
    if (task === this.task || !this.mayLeave(task === 'existing' ? 'connect' : 'find')) return;
    this.task = task;
    if (task !== 'companion') {
      this.clear();
      this.go(task === 'existing' ? 'connect' : 'find');
    } else this.go(this.place ? this.firstStep : 'find');
  }

  /** Where a task goes once it has its place. */
  get firstStep(): Step {
    return this.task === 'companion' ? 'channels' : this.task === 'existing' ? 'review' : 'place';
  }

  /** Asked before leaving while a node is being set up; true lets it go (USB-38, UI-22). */
  readonly guards = new Set<(to: Step) => boolean>();

  mayLeave(to: Step): boolean {
    return [...this.guards].every((guard) => guard(to));
  }

  go(step: Step): void {
    if (step === this.step || !this.mayLeave(step)) return;
    history.pushState({ step }, '');
    this.show(step);
  }

  show(step: Step): void {
    const needsPlace = PLACED.includes(step) || (step === 'send' && this.task === 'repeater');
    this.step = this.place || !needsPlace ? step : 'find';
    this.isPicking = false;
    this.chosen = null;
  }

  /** Nothing of one device is kept for the next (UI-56, ZONE-54). */
  startOver(): void {
    if (!this.mayLeave('start')) return;
    this.clear();
    this.go('start');
  }

  /** Nothing of one device kept: its place, edits, limits and passwords. */
  clear(): void {
    // A place still on its way is not put after this.
    ++this.#loads;
    this.loading = false;
    this.place = null;
    this.limits = {};
    this.changed = {};
    this.typed = null;
    this.ownerInfo = '';
    this.adminPassword = '';
    this.noPassword = false;
    this.custom = [];
    this.channelRegions = true;
    this.copyFor = 0;
    this.isRefused = false;
  }
}

export const plan = new Plan();
