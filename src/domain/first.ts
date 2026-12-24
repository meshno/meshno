// What `View this first` names for a place (CHAN-48, UI-64): the default region, the regions the
// repeaters around answer with, and a channel to add.
import type { Offered } from './channels';
import { defaultRegionOf } from './commands';
import type { Defaults } from './country';
import type { Location, Region } from './regions';
import { resolveSettings } from './settings';

export interface Story {
  /** The country's default region for the place (CTRY-65); null is none. */
  home: string | null;
  /** What Discover Regions finds: the default region first, then the rest of the place's. */
  found: string[];
  /** A channel narrower than the country, with its region. */
  channel: (Offered & { region: string }) | null;
}

/** As many regions as the drawn list has room for. */
const FOUND = 6;

export function storyOf(
  offered: Offered[],
  regions: Region[],
  location: Location,
  defaults: Pick<Defaults, 'settings'>,
): Story {
  const { file } = location.country;
  // The country's, not what the user changed for a repeater (as CHAN-49).
  const home = defaultRegionOf(
    resolveSettings(file, defaults).defaultRegion.value,
    regions,
    location,
  );
  const byName = new Map(regions.map((region) => [region.name, region]));
  const scoped = offered.filter(
    (channel): channel is Offered & { region: string } => channel.region !== null,
  );
  const found = [...new Set([...(home ? [home] : []), ...scoped.map(({ region }) => region)])];
  // The place's own, without advice for visitors: one that stays where it is added.
  const channel =
    scoped.find(({ region, roam, country }) => {
      const level = byName.get(region)?.level;
      return country === file.id && !roam && level !== 'always' && level !== 'country';
    }) ?? null;
  return { home, found: found.slice(0, FOUND), channel };
}
