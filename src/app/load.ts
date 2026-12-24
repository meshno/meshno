// Loads countries when a place could need them (ZONE-65, ZONE-66).
import { joinData, type AreasFile } from '../domain/areas';
import {
  makeCountry,
  type Airport,
  type Country,
  type CountryFile,
  type Defaults,
  type IndexEntry,
  type ListedPlace,
  type ZoneData,
} from '../domain/country';
import type { Place } from '../domain/geo';
import { toLoad, type Limits, type Site } from '../domain/regions';
import { makeIndex, type Searchable, type SearchIndex } from '../domain/search';

/** Reads a file of `countries/`. */
export type Read = (path: string) => Promise<unknown>;

/** The paths of all files there are, in `countries/`. */
export interface Source {
  read: Read;
  paths: string[];
}

type Zones = Record<string, ZoneData[]>;

export class Loader {
  readonly #source: Source;
  readonly index: IndexEntry[];
  readonly defaults: Defaults;
  readonly #kept = new Map<string, Promise<unknown>>();

  constructor(source: Source, index: IndexEntry[], defaults: Defaults) {
    this.#source = source;
    this.index = index;
    this.defaults = defaults;
  }

  /** What is needed for the regions of a place, with these countries. */
  async siteFor(place: Place, limits: Limits = {}): Promise<Site> {
    return this.siteOf(toLoad(place, this.index, limits).map(({ id }) => id));
  }

  async siteOf(ids: string[], forNames: string[] = []): Promise<Site> {
    const [airports, ...countries] = await Promise.all([
      this.#file('airports.json') as Promise<Airport[]>,
      ...this.index
        .filter(({ id }) => ids.includes(id))
        .map(({ id }) => this.#country(id, forNames.includes(id))),
    ]);
    return { airports, countries, defaults: this.defaults };
  }

  /** The names for search of one country. */
  places(id: string): Promise<ListedPlace[]> {
    return this.#file(`${id}/places.json`) as Promise<ListedPlace[]>;
  }

  /** The names of all countries, and of the zones of their searchable levels. */
  searchIndex(): Promise<SearchIndex> {
    return this.#once('search', async () => {
      const files = await Promise.all(this.index.map(({ id }) => this.file(id)));
      const searchable = await Promise.all(files.map((file) => this.#searchable(file)));
      const letters = [this.defaults.search, ...files.map(({ search }) => search)].map(
        (search) => search.letters ?? {},
      );
      return makeIndex(searchable, letters);
    });
  }

  file(id: string): Promise<CountryFile> {
    return this.#file(`${id}.json`) as Promise<CountryFile>;
  }

  async #searchable(file: CountryFile): Promise<Searchable> {
    const zones = await Promise.all(
      file.search.levels.map(async (level) => {
        const files = (await this.#files(file.id, 'zones', [level])) as Zones[];
        return files
          .flatMap((one) => one[level] ?? [])
          .map(({ code, name, names = [] }) => ({ level, code, name, names }));
      }),
    );
    return { country: file.id, places: await this.places(file.id), zones: zones.flat() };
  }

  /** Levels that only name places are in files of their own, and loaded for names alone. */
  #country(id: string, forNames: boolean): Promise<Country> {
    return this.#once(`${id} ${String(forNames)}`, async () => {
      const file = await this.file(id);
      const naming = forNames ? [] : file.levels.filter(({ one }) => one).map((level) => level.id);
      const [zones, areas] = await Promise.all([
        this.#files(id, 'zones', null, naming),
        this.#files(id, 'areas', null, naming),
      ]);
      return makeCountry(file, joinData(zones as Zones[], areas as AreasFile[]));
    });
  }

  /** A country's files of a kind: of some levels only, or without some. */
  #files(
    id: string,
    kind: 'zones' | 'areas',
    levels: string[] | null,
    without: string[] = [],
  ): Promise<unknown[]> {
    const name = new RegExp(`^${id}/${kind}(?:\\.([^./]+))?\\.json$`);
    const paths = this.#source.paths.filter((path) => {
      const match = name.exec(path);
      if (!match) return false;
      const level = match[1] ?? '';
      return levels ? levels.includes(level) : !without.includes(level);
    });
    return Promise.all(paths.map((path) => this.#file(path)));
  }

  #file(path: string): Promise<unknown> {
    return this.#once(path, () => this.#source.read(path));
  }

  /** What failed is tried again the next time. */
  #once<T>(key: string, make: () => Promise<T>): Promise<T> {
    const kept = this.#kept.get(key);
    if (kept) return kept as Promise<T>;
    const made = make();
    this.#kept.set(key, made);
    made.catch(() => this.#kept.delete(key));
    return made;
  }
}
