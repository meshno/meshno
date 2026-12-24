// A region's level and why a place has it, in words (UI-44, UI-93).
import { say, texts } from '../app/plan.svelte';
import type { Country } from '../domain/country';
import type { Region } from '../domain/regions';
import { sideOf } from '../map/shapes';

const t = texts.regions;

export const titleOf = ({ title }: Region): string => say(title);

export function levelOf({ country, level }: Region, countries: Country[]): string {
  if (level === 'always') return t.always;
  if (level === 'country') return t.country;
  const file = countries.find((one) => one.file.id === country)?.file;
  return file?.levels.find(({ id }) => id === level)?.label.en ?? level;
}

/** `own`: the country the place is in. */
export function whyOf(region: Region, own: string | undefined): string {
  const { why } = region;
  if (sideOf(region, own) === 'across')
    return `${t.across}${'km' in why ? `, ${texts.km(why.km)}` : ''}`;
  switch (why.kind) {
    case 'near':
      return t.near(why.km);
    case 'point':
      return t.point(why.km);
    case 'closest':
      return t.closest(why.km);
    case 'inside':
      return t.inside;
    case 'always':
      return '';
  }
}
