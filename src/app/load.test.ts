import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import index from '../../countries/index.json';
import defaults from '../../countries/defaults.json';
import type { IndexEntry } from '../domain/country';
import { locate, regionsAt } from '../domain/regions';
import { search } from '../domain/search';
import { nameStart } from '../domain/names';
import { readFiles, siteOf } from '../../tools/site';
import { Loader } from './load';

const ROOT = new URL('../../countries/', import.meta.url);
const paths = readdirSync(ROOT, { recursive: true, encoding: 'utf8' });

function loader(fails: (path: string) => boolean = () => false): {
  loader: Loader;
  read: string[];
} {
  const read: string[] = [];
  const source = {
    paths,
    read: (path: string) => {
      read.push(path);
      if (fails(path)) return Promise.reject(new Error(`no ${path}`));
      return Promise.resolve(JSON.parse(readFileSync(new URL(path, ROOT), 'utf8')) as unknown);
    },
  };
  return { loader: new Loader(source, index as unknown as IndexEntry[], defaults), read };
}

const bryggen = { lat: 60.3975, lon: 5.3245 };

describe('loading', () => {
  it('is only what a place could need, and gives what all give (ZONE-65, ZONE-66)', async () => {
    const { loader: one, read } = loader();
    const site = await one.siteFor(bryggen);
    expect(read.sort()).toEqual(
      ['airports.json', 'no.json', 'no/areas.json', 'no/zones.json'].sort(),
    );
    const names = (from: typeof site) => regionsAt(bryggen, from)?.map(({ name }) => name);
    expect(names(site)).toEqual(names(siteOf(readFiles())));
  });

  it('is of the countries in reach, and of the user’s border limit', async () => {
    const ids = async (place: typeof bryggen, border?: number) =>
      (await loader().loader.siteFor(place, border === undefined ? {} : { border })).countries.map(
        ({ file }) => file.id,
      );
    expect(await ids({ lat: 55.605, lon: 13.0038 })).toEqual(['se', 'dk']);
    expect(await ids(bryggen, 300)).toEqual(['no', 'se']);
    expect(await ids({ lat: 0, lon: 0 })).toEqual([]);
  });

  it('is of the levels that only name places when names are asked for', async () => {
    const { loader: one, read } = loader();
    const site = await one.siteOf(['no'], ['no']);
    expect(read).toContain('no/areas.postnummer.json');
    const location = locate(bryggen, site);
    expect(location && nameStart(bryggen, location)).toBe('NO-5003');
  });

  it('is once, and again where it failed', async () => {
    let isDown = true;
    const { loader: one, read } = loader((path) => isDown && path === 'no/areas.json');
    await expect(one.siteFor(bryggen)).rejects.toThrow('no no/areas.json');
    isDown = false;
    await one.siteFor(bryggen);
    await one.siteFor(bryggen);
    expect(read.filter((path) => path === 'no/areas.json')).toHaveLength(2);
    expect(read.filter((path) => path === 'no/zones.json')).toHaveLength(1);
  });

  it('is of all names for the search, and no areas (ZONE-81)', async () => {
    const { loader: one, read } = loader();
    const { found } = search(await one.searchIndex(), '5014', 3);
    expect(found[0]).toMatchObject({ country: 'no', name: 'Bergen' });
    expect(read.filter((path) => path.includes('areas'))).toEqual([]);
    expect(read).toContain('dk/places.json');
  });
});
