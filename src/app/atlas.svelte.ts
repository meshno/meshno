// What `Regions` of `Countries` shows, for the card and the map alike (UI-93, MAP-102, MAP-103).
import { regionName, type Country, type Zone } from '../domain/country';
import type { Place } from '../domain/geo';
import { locate, regionsAt, type Region, type Site } from '../domain/regions';
import { levelsOf, middleOf, regionsOfLevel } from '../map/mosaic';
import { loader } from './plan.svelte';

class Atlas {
  site = $state.raw<Site | null>(null);
  #level = $state<string | null>(null);
  /** By its name: the one that stands out. */
  chosen = $state<string | null>(null);
  /** What a link asks for, until its country is there (UI-101). */
  wanted = $state.raw<{ level: string | null; region: string | null } | null>(null);

  readonly country = $derived<Country | null>(this.site?.countries[0] ?? null);
  readonly levels = $derived(this.country ? levelsOf(this.country) : []);
  readonly level = $derived(this.levels.find(({ id }) => id === this.#level) ?? this.levels[0]);
  readonly regions = $derived<Region[]>(
    this.site && this.country && this.level
      ? regionsOfLevel(this.country, this.level, this.site)
      : [],
  );
  readonly region = $derived(this.regions.find(({ name }) => name === this.chosen) ?? null);
  /** Where one starts to set up a node for it. */
  readonly middle = $derived(this.region && this.site && middleOf(this.region, this.site));

  /** Where a repeater is thought of, and what was loaded for it. */
  pin = $state.raw<Place | null>(null);
  #pinSite = $state.raw<Site | null>(null);
  /** Where it was put, not each step of a drag: the map keeps that in view. */
  placed = $state.raw<Place | null>(null);
  #puts = 0;
  readonly pinSite = $derived(this.pin && this.#pinSite);
  readonly location = $derived(this.pin && this.#pinSite && locate(this.pin, this.#pinSite));
  /** What it would get there; none where no country has the place. */
  readonly given = $derived<Region[]>(
    (this.pin && this.#pinSite && regionsAt(this.pin, this.#pinSite)) ?? [],
  );
  /** The one of them that stands out. */
  readonly picked = $derived(this.given.find(({ name }) => name === this.chosen) ?? null);

  async put(place: Place): Promise<void> {
    const mine = ++this.#puts;
    const site = await loader.siteFor(place);
    if (mine !== this.#puts) return;
    const wasPinned = this.pin !== null;
    this.#pinSite = site;
    this.pin = place;
    this.placed = place;
    if (!wasPinned || !this.picked) this.chosen = null;
  }

  /** As it is dragged, by what is there already; where it is let go it is put. */
  drag(place: Place): void {
    if (this.pin) this.pin = place;
  }

  unpin(): void {
    this.#puts++;
    this.pin = null;
    this.placed = null;
    this.chosen = null;
  }

  async load(id: string): Promise<void> {
    const site = await loader.siteOf([id]);
    if (this.country?.file.id !== id) {
      // A pin that went over the border brought its country with it.
      if (this.location?.country.file.id !== id) this.unpin();
      this.#level = null;
      this.site = site;
    }
    const { wanted } = this;
    if (wanted === null) return;
    this.wanted = null;
    const level = this.levels.find((one) =>
      this.country
        ? regionsOfLevel(this.country, one, site).some(({ name }) => name === wanted.region)
        : false,
    );
    // A level that is not there is as if left out.
    if (level) this.show(level.id, wanted.region);
    else if (wanted.level !== null) this.show(wanted.level);
  }

  show(level: string, name: string | null = null): void {
    this.#level = level;
    this.chosen = name;
  }

  /** Those of a zone's groups or members that are regions. */
  regionsOf(zones: Iterable<Zone>): { level: string; name: string; title: string }[] {
    return [...zones].flatMap((zone) => {
      const level = this.levels.find(({ id }) => id === zone.level);
      const name = level && regionName(level, zone.code);
      return name ? [{ level: zone.level, name, title: zone.name }] : [];
    });
  }
}

export const atlas = new Atlas();
