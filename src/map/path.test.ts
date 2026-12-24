import { describe, expect, it } from 'vitest';
import type { Contact } from '../domain/companion';
import { along, boundsOfPlaces, featuresOf, labelOf, stopsOf, type Stop } from './path';

const contact = (
  key: string,
  name: string,
  at: Contact['at'],
  path: Contact['path'] = [],
): Contact => ({
  key,
  type: 2,
  name,
  path,
  at,
  heard: 0,
});
const fløyen = contact('5003'.padEnd(64, 'f'), 'Fløyen', { lat: 60.3975, lon: 5.3245 }, [
  '3c',
  'ab',
  'cd',
]);
const ulriken = contact('3c'.padEnd(64, '1'), 'Ulriken', { lat: 60.3779, lon: 5.3868 });
const twins = [contact('ab'.padEnd(64, '1'), 'A', null), contact('ab'.padEnd(64, '2'), 'B', null)];
const city = { lat: 60.3913, lon: 5.3221 };
const t = {
  you: 'You',
  atPlace: (name: string) => `${name} (put)`,
  unsure: (hash: string) => `${hash}?`,
};

describe('the path (MAP-49 to MAP-53)', () => {
  const stops = stopsOf({
    companionAt: city,
    repeater: fløyen,
    contacts: [fløyen, ulriken, ...twins],
    place: null,
  });

  it('goes from the companion through each hop to the repeater, a hop drawn only for one contact with a position', () => {
    expect(stops.map((stop) => [stop.kind, stop.at !== null])).toEqual([
      ['companion', true],
      ['hop', true],
      ['hop', false],
      ['hop', false],
      ['repeater', true],
    ]);
    const hops = stops.filter((stop): stop is Stop & { kind: 'hop' } => stop.kind === 'hop');
    expect(hops.map((stop) => labelOf(stop, t))).toEqual(['Ulriken', 'ab?', 'cd?']);
  });

  it('a repeater without a position is at the place the user gave, marked as that (MAP-53)', () => {
    const last = stopsOf({
      companionAt: null,
      repeater: contact(fløyen.key, 'Fløyen', null),
      contacts: [],
      place: city,
    }).at(-1);
    expect(last).toEqual({ kind: 'repeater', name: 'Fløyen', at: city, isPlace: true });
    expect(last && labelOf(last, t)).toBe('Fløyen (put)');
  });

  it('without a known path, the repeater alone after the companion (MAP-52)', () => {
    const flood = stopsOf({
      companionAt: city,
      repeater: { ...fløyen, path: 'unknown' },
      contacts: [],
      place: null,
    });
    expect(flood.map(({ kind }) => kind)).toEqual(['companion', 'repeater']);
  });

  it('draws a leg whole, and dashed across a gap (MAP-51)', () => {
    const { features } = featuresOf(stops, (stop) => labelOf(stop, t));
    const lines = features.filter(({ geometry }) => geometry.type === 'LineString');
    expect(lines.map(({ properties }) => properties.kind)).toEqual(['leg', 'gap']);
    // Each length once, at its middle.
    const lengths = features.filter(({ properties }) => properties.kind === 'km');
    expect(lengths.map(({ properties }) => 'km' in properties && properties.km)).toEqual([
      '3.9',
      '4.1',
    ]);
  });

  it('is brought into view whole (MAP-98)', () => {
    expect(boundsOfPlaces([city, { lat: 60.4, lon: 5.2 }])).toEqual([5.2, 60.3913, 5.3221, 60.4]);
    expect(boundsOfPlaces([])).toBeNull();
  });
});

describe('what moves along the path (MAP-54)', () => {
  it('is where its part is, each leg counted by its length', () => {
    const line: [number, number][] = [
      [0, 0],
      [3, 0],
      [3, 1],
    ];
    expect(along(line, 0)).toEqual([0, 0]);
    expect(along(line, 0.5)).toEqual([2, 0]);
    expect(along(line, 1)).toEqual([3, 1]);
  });
});
