import { describe, expect, it } from 'vitest';
import names from '../../countries/channels.json';
import defaults from '../../countries/defaults.json';
import { airports, moana, moanaData, okria, okriaData } from '../../test/invented';
import { readFiles, siteOf } from '../../tools/site';
import { channelsAt } from './channels';
import { makeCountry } from './country';
import { storyOf } from './first';
import { locate, regionsAt, type Site } from './regions';

function at(site: Site, lat: number, lon: number, given: Record<string, string> = names) {
  const place = { lat, lon };
  const location = locate(place, site);
  const regions = regionsAt(place, site);
  if (!location || !regions) throw new Error('not in a country');
  return storyOf(channelsAt(place, site, given) ?? [], regions, location, site.defaults);
}

describe('the default region, as the country gives it (CHAN-48, CTRY-65)', () => {
  const site = siteOf(readFiles());

  it.each([
    ['Bergen', 60.3975, 5.3245, 'no', 'vestlandet no-vest'],
    ['Odense', 55.4, 10.39, 'dk', 'dk-fyn dk-fyn'],
    ['Malmö', 55.605, 13.0038, 'se', 'skane se12'],
  ])('%s', (_, lat, lon, home, channel) => {
    const story = at(site, lat, lon);
    expect(story.home).toBe(home);
    expect(story.found[0]).toBe(home);
    expect(`${String(story.channel?.name)} ${String(story.channel?.region)}`).toBe(channel);
  });

  it('finds each region once, and no more than the list has room for', () => {
    const { found } = at(site, 60.3975, 5.3245);
    expect(new Set(found).size).toBe(found.length);
    expect(found.length).toBeLessThanOrEqual(6);
  });
});

describe('a country whose default region is none', () => {
  const none = { defaultRegion: { value: 'none', source: 'invented' } };
  const site = {
    countries: [
      makeCountry({ ...moana, settings: { ...moana.settings, ...none } }, moanaData),
      makeCountry(okria, okriaData),
    ],
    airports,
    defaults,
  };

  it('names none, and finds the place’s regions', () => {
    const story = at(site, 0.2, 179.75, { 'xa-s': 'tonga', 'xa-n': 'tokelau' });
    expect(story.home).toBeNull();
    expect(story.found.length).toBeGreaterThan(0);
    expect(story.channel?.region).toBe('xa-s');
  });
});
