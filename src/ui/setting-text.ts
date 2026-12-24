// A setting's value in words (UI-51), for where it is chosen and where a country's are shown.
import { texts } from '../app/plan.svelte';
import type { Level } from '../domain/country';
import { pathHashReach, type ResolvedSettings, type Settings } from '../domain/settings';
import { pageTexts } from '../text/pages';

const t = texts.settings;

export function sayValue(
  name: keyof Settings,
  value: string | number | null,
  levels: readonly Level[],
): string {
  if (value === null) return t.notSent;
  if (value === 0 && (name === 'advertInterval' || name === 'floodAdvertHours')) return t.off;
  // Hop limits in words (UI-51).
  if (name === 'floodMax' || name === 'floodMaxAdvert' || name === 'unscopedHops') {
    if (value === 0) return t.noHops[name];
    if (value === 64) return t.noLimit;
    if (typeof value === 'number') return t.hops(value);
  }
  if (name === 'pathHashMode' && typeof value === 'number') {
    const { bytes, hops } = pathHashReach(value);
    return t.pathHash(bytes, hops);
  }
  const level = levels.find(({ id }) => name === 'defaultRegion' && id === value);
  return level?.label.en ?? t.values[String(value)] ?? String(value);
}

type Name = keyof ResolvedSettings;
const said = pageTexts.countriesPage;

/** Every setting but the timing, which is a table, by what it is about (UI-92). */
export const GROUPS: { id: keyof typeof said.groups; names: Name[] }[] = [
  { id: 'radio', names: ['frequency', 'bandwidth', 'spreadingFactor', 'codingRate', 'dutyCycle'] },
  { id: 'power', names: ['txPower', 'femRxGain', 'rxGain', 'agcResetInterval', 'powerSaving'] },
  { id: 'floods', names: ['unscoped', 'unscopedHops', 'floodMax', 'loopDetect', 'pathHashMode'] },
  { id: 'adverts', names: ['advertInterval', 'floodAdvertHours', 'floodMaxAdvert'] },
  { id: 'rest', names: ['defaultRegion', 'multiAcks', 'sharePosition', 'guestPassword'] },
];

export const nameOf = (name: Name): string =>
  said.names[name] ?? (t.names as Partial<Record<Name, string>>)[name] ?? name;

/** What a country gives a repeater, with its unit. */
export function sayCountryValue(
  name: Name,
  from: ResolvedSettings,
  levels: readonly Level[],
): string {
  const { value } = from[name];
  // A range is by the repeater's key (SET-40).
  if (Array.isArray(value)) return said.byKey(value.map(String).join('–'));
  if (value === null && name === 'guestPassword') return said.none;
  const inWords = said.values[name]?.[String(value)];
  if (inWords) return inWords;
  const unit = said.units[name];
  return sayValue(name, value, levels) + (unit && value !== null ? ` ${unit}` : '');
}
