// Tells the story of `Why regions` on the map (UI-90): one companion's message, near and slow at first,
// then as far as it goes, then again within a region. It is the simulated mesh with nobody else
// sending, so it is the same each time.
import { kmToPoint, type Place } from '../domain/geo';
import { regionsAt } from '../domain/regions';
import type { Bounds, Free, RegionMap } from '../map/map';
import type { MadeStory } from '../sim/nodes';
import { pathOf, type Message } from '../sim/run';
import { pageTexts } from '../text/pages';
import type { Simulation, Telling } from './simulated.svelte';
import { loader, plan, say } from './plan.svelte';
import { story, type Reach, type StoryStep } from './story.svelte';

/** How near the map comes to a companion, to what hears it, and to the region. */
const CLOSE = 14.5;
const NEAR = 12.5;
/** The map follows a flood at most this often, and takes so long to move, ms. */
const FOLLOW_MS = 1200;
const EASE_MS = 1600;
/** So many repeat it before the second step stands still. */
const FIRST = 3;
/** Time goes slower near, and faster the further it is. */
const SLOW = 0.4;
const FASTEST = 8;
const REGION_PACE = 0.7;
/** The whole path to the far end is seen this long before the map goes there, ms. */
const BEFORE_FAR_MS = 8000;
const TO_FAR_MS = 4500;
const AT_FAR_MS = 1500;
/** Region after region, time goes this much faster, and each is seen so long when it is over, ms. */
const RUSH = 2.5;
const BETWEEN_REACHES_MS = 1600;
const FAR = 8.5;
/** It is seen to send there this often, ms. */
const PULSE_MS = 1600;
/** The gap is seen close, and is mended this long after the message has stopped there, ms. */
const AT_GAP = 8;
const BEFORE_MENDED_MS = 4000;

export class Teller {
  readonly #simulation: Simulation;
  readonly #map: RegionMap;
  readonly #free: () => Free;
  readonly #companion: number;
  readonly #region: string;
  readonly #gap: MadeStory['gap'];
  readonly #countries: Map<string, string>;
  #looking: { bounds: Bounds; closest: number } | null = null;

  static async make(
    simulation: Simulation,
    map: RegionMap,
    free: () => Free,
  ): Promise<Teller | null> {
    const told = await storyOf(simulation.stories);
    if (!told) return null;
    const { companion, gap } = told;
    const at = simulation.placeOf(companion);
    const titles = await titlesAt(at);
    story.place = told.place;
    story.region = titles.get(told.region) ?? told.region;
    story.reaches = reachesOf(simulation, companion, titles);
    story.everywhere = simulation.countOf(companion, null);
    story.within = simulation.countOf(companion, told.region);
    story.gap = {
      name: simulation.nameOf(gap.node),
      region: titles.get(gap.region) ?? gap.region,
      all: simulation.countOf(companion, gap.region),
    };
    const files = await Promise.all(loader.index.map(({ id }) => loader.file(id)));
    const countries = new Map(files.map(({ id, names }) => [id, say(names)]));
    return new Teller(simulation, map, free, told, countries);
  }

  private constructor(
    simulation: Simulation,
    map: RegionMap,
    free: () => Free,
    told: MadeStory,
    countries: Map<string, string>,
  ) {
    this.#countries = countries;
    this.#simulation = simulation;
    this.#map = map;
    this.#free = free;
    this.#companion = told.companion;
    this.#region = told.region;
    this.#gap = told.gap;
  }

  show(step: StoryStep): void {
    const { isStill } = story;
    story.isShown = isStill;
    this.#simulation.onTick = null;
    const { lat, lon } = this.#simulation.placeOf(this.#companion);
    this.#map.say(step === 'companion' ? [lon, lat] : null, pageTexts.story.message);
    if (step === 'companion') this.#showCompanion();
    else if (step === 'repeater') this.#showRepeater(isStill);
    else if (step === 'flood') this.#showFlood(isStill);
    else if (step === 'far') this.#showFar(isStill);
    else if (step === 'region') this.#showWithin(this.#region, isStill);
    else if (step === 'choose') this.#showReaches(isStill);
    else if (step === 'gap') this.#showGap(isStill);
    else this.#showEnd();
  }

  stop(): void {
    this.#simulation.onTick = null;
    this.#map.say(null);
  }

  #send(region: string | null, telling: Telling = {}): Message {
    story.repeated = 0;
    story.isMended = false;
    story.reached = [];
    return this.#simulation.tell(this.#companion, region, pageTexts.story.you, telling);
  }

  #look(bounds: Bounds, closest: number, ms = EASE_MS): void {
    this.#looking = { bounds, closest };
    this.#map.bringIntoView(bounds, this.#free(), closest, ms);
  }

  /** Again where it looked, as the card has grown or shrunk over the map. */
  lookAgain(): void {
    if (this.#looking) this.#look(this.#looking.bounds, this.#looking.closest, 500);
  }

  #showCompanion(): void {
    this.#send(null);
    this.#look(this.#simulation.boxOf([this.#companion]), CLOSE);
    story.isShown = true;
  }

  /** Only the companion and those that hear it: that others hear them comes next. */
  #showRepeater(isStill: boolean): void {
    const simulation = this.#simulation;
    const near = [this.#companion, ...simulation.hearersOf(this.#companion)];
    const message = this.#send(null, { near });
    this.#look(simulation.boxOf(near), NEAR);
    const isThere = (): boolean => message.route.length >= FIRST;
    if (isStill) this.#skip(isThere);
    else {
      simulation.pace = SLOW;
      simulation.onTick = () => {
        if (!isThere()) return;
        simulation.pace = 0;
        story.isShown = true;
      };
    }
  }

  /** Goes on where the second step stood still, and draws back as it spreads. */
  #showFlood(isStill: boolean): void {
    const message = this.#send(null);
    this.#skip(() => message.route.length >= FIRST);
    this.#follow(message, isStill);
  }

  /** Wider and wider, from the region after the one that was just seen; standing still, the widest. */
  #showReaches(isStill: boolean): void {
    const seen = story.reaches.findIndex(({ region }) => region === this.#region);
    const last = story.reaches.length - 1;
    const send = (at: number): void => {
      story.choice = at;
      const reach = story.reaches[at];
      if (!reach) return;
      this.#showWithin(reach.region, isStill, RUSH, () => {
        if (at < last) send(at + 1);
        else story.isShown = true;
      });
    };
    send(isStill ? last : Math.min(seen + 1, last));
  }

  /** The map draws back with a message as it spreads, and time goes faster the further it is. */
  #follow(message: Message, isStill: boolean): void {
    const simulation = this.#simulation;
    const boxNow = (): Bounds =>
      simulation.boxOf([this.#companion, ...message.route.map(({ to }) => to)]);
    if (isStill) {
      this.#skip(() => message.isOver);
      this.#look(boxNow(), NEAR);
      this.#count(message);
      return;
    }
    let box = '';
    let last = 0;
    simulation.pace = SLOW;
    simulation.onTick = () => {
      this.#count(message);
      simulation.pace = paceOf(message);
      if (message.isOver) story.isShown = true;
      const now = this.#simulation.clock;
      const next = String(boxNow());
      if (next === box || now - last < FOLLOW_MS) return;
      box = next;
      last = now;
      this.#look(boxNow(), NEAR);
    };
  }

  /** How many passed it on, and in which other countries. */
  #count({ route, from, region }: Message): void {
    story.repeated = route.length;
    const own = this.#simulation.countryOf(from);
    // Near a border repeaters carry the other side's region as well: no news of one with a region.
    const reached = (region === null ? route : [])
      .map(({ to }) => this.#simulation.countryOf(to))
      .filter((country, i, all) => country !== own && all.indexOf(country) === i)
      .map((country) => this.#countries.get(country) ?? country);
    if (reached.length !== story.reached.length) story.reached = reached;
  }

  /** The whole path to the one furthest off, and then there. */
  #showFar(isStill: boolean): void {
    const simulation = this.#simulation;
    const message = this.#send(null);
    this.#skip(() => message.isOver);
    this.#count(message);
    const from = simulation.placeOf(this.#companion);
    const kmTo = (index: number): number => {
      const { lat, lon } = simulation.placeOf(index);
      return kmToPoint(from, [lon, lat]);
    };
    const end = message.route.map(({ to }) => to).reduce((a, b) => (kmTo(b) > kmTo(a) ? b : a));
    const path = pathOf({ ...message, to: end });
    // Between the two ends: the companion sent it first, and the last is the one that is met.
    story.far = { name: simulation.nameOf(end), km: Math.round(kmTo(end)), hops: path.length - 2 };
    simulation.showPathTo(end, pageTexts.story.farName(story.far));
    this.#look(wider(simulation.boxOf(path)), NEAR);
    if (isStill) return;
    const start = this.#simulation.clock;
    let isThere = false;
    let pulsed = 0;
    const { lat, lon } = simulation.placeOf(end);
    simulation.onTick = () => {
      const now = this.#simulation.clock;
      if (now - pulsed >= PULSE_MS) {
        pulsed = now;
        this.#map.move({ kind: 'flood', at: [lon, lat], ms: PULSE_MS });
      }
      if (now - start >= BEFORE_FAR_MS + TO_FAR_MS + AT_FAR_MS) story.isShown = true;
      if (isThere || now - start < BEFORE_FAR_MS) return;
      isThere = true;
      this.#look(simulation.boxOf([end]), FAR, TO_FAR_MS);
    };
  }

  /** One repeater without regions stops it; then it has them, and the message goes on from there. */
  #showGap(isStill: boolean): void {
    const simulation = this.#simulation;
    const { region, node } = this.#gap;
    const mend = (): void => {
      const message = this.#send(region, { mended: node });
      story.isMended = true;
      const isPast = (): boolean => message.route.some(({ to }) => to === node);
      this.#skip(() => message.isOver || (isPast() && !isStill));
      this.#count(message);
      simulation.pace = REGION_PACE;
      let isFramed = false;
      simulation.onTick = () => {
        if (simulation.frame && !isFramed) {
          isFramed = true;
          this.#look(simulation.frame, NEAR);
        }
        this.#count(message);
        simulation.pace = paceOf(message);
        if (message.isOver) story.isShown = true;
      };
    };
    this.#look(wider(simulation.boxOf([this.#companion, node])), AT_GAP);
    if (isStill) {
      mend();
      return;
    }
    const message = this.#send(region, { gap: node });
    let stopped = 0;
    simulation.pace = 1;
    simulation.onTick = () => {
      this.#count(message);
      simulation.pace = 2 * paceOf(message);
      if (!message.isOver) return;
      stopped ||= this.#simulation.clock;
      if (this.#simulation.clock - stopped >= BEFORE_MENDED_MS) mend();
    };
  }

  /** Sent to a region, which is framed; `then` when it has been seen where it stops. */
  #showWithin(
    region: string,
    isStill: boolean,
    rush = 1,
    then = (): void => {
      story.isShown = true;
    },
  ): void {
    const message = this.#send(region);
    const simulation = this.#simulation;
    // Its shape comes when its areas have; until then what hears it is near enough.
    if (rush === 1)
      this.#look(
        simulation.boxOf([this.#companion, ...simulation.hearersOf(this.#companion)]),
        NEAR,
      );
    let isFramed = false;
    let over = 0;
    simulation.onTick = () => {
      if (!isFramed && simulation.frame) {
        isFramed = true;
        this.#look(simulation.frame, NEAR);
      }
      this.#count(message);
      if (isStill) return;
      simulation.pace = message.isOver ? 0 : rush * Math.max(paceOf(message), REGION_PACE);
      if (!message.isOver) return;
      over ||= simulation.clock;
      if (simulation.clock - over < BETWEEN_REACHES_MS) return;
      simulation.onTick = null;
      then();
    };
    if (isStill) {
      this.#skip(() => message.isOver);
      this.#count(message);
    } else simulation.pace = rush * REGION_PACE;
  }

  /** All that pass it on when each carries the region. */
  #showEnd(): void {
    const simulation = this.#simulation;
    const message = this.#send(this.#gap.region);
    this.#skip(() => message.isOver);
    this.#count(message);
    this.#look(simulation.boxOf([this.#companion, ...message.route.map(({ to }) => to)]), NEAR);
  }

  #skip(until: () => boolean): void {
    while (!until()) this.#simulation.advance(100);
  }
}

/** With room round it, for what is written at its edge. */
const wider = ([west, south, east, north]: Bounds): Bounds => {
  const [x, y] = [(east - west) * 0.15, (north - south) * 0.2];
  return [west - x, south - y, east + x, north + y];
};

/** Slow while few have it, faster the more do, and still when it is over. */
const paceOf = ({ route, isOver }: Message): number =>
  isOver ? 0 : Math.min(SLOW + route.length / 20, FASTEST);

/** The reader's country's, by their plan or language, else the first there is. */
async function storyOf(stories: readonly MadeStory[]): Promise<MadeStory | undefined> {
  const files = await Promise.all(stories.map(({ country }) => loader.file(country)));
  const own = plan.location?.country.file.id;
  const language = navigator.language.slice(0, 2);
  return (
    stories.find(({ country }) => country === own) ??
    stories.find((_, i) => files[i]?.languages[0] === language) ??
    stories[0]
  );
}

/** What each region of a place is called in words. */
async function titlesAt(place: Place): Promise<Map<string, string>> {
  const site = await loader.siteFor(place);
  return new Map((regionsAt(place, site) ?? []).map(({ name, title }) => [name, say(title)]));
}

/** The companion's regions, those fewer repeaters carry first, those of one name once. */
function reachesOf(
  simulation: Simulation,
  companion: number,
  titles: Map<string, string>,
): Reach[] {
  const sized = simulation
    .scopesOf(companion)
    .map((region) => ({ region, name: titles.get(region) ?? region }))
    .sort((a, b) => simulation.carriersOf(a.region) - simulation.carriersOf(b.region));
  return sized.filter(({ name }, i) => sized.findIndex((one) => one.name === name) === i);
}
