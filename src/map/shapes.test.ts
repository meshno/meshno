import { describe, expect, it } from 'vitest';
import { airports, moana, moanaData, okria, okriaData } from '../../test/invented';
import defaults from '../../countries/defaults.json';
import { makeCountry } from '../domain/country';
import { kmToPoint, type Position } from '../domain/geo';
import { regionsAt, type Site } from '../domain/regions';
import dark from './dark.json';
import { MAP_HOST } from './host';
import light from './light.json';
import { boundsOf, circleAround, oneOf, outlineOf, reachOf, shapesOf, towardsOf } from './shapes';

const site: Site = {
  countries: [makeCountry(moana, moanaData), makeCountry(okria, okriaData)],
  airports,
  defaults,
};
const vaitu = { lat: 0.2, lon: 179.75 };
const border = { lat: 0.2, lon: -179.65 };
const at = (place: typeof vaitu) => shapesOf(regionsAt(place, site) ?? [], site);
const named = (place: typeof vaitu, name: string) =>
  at(place).features.find(({ properties }) => properties.name === name);

describe('the shapes of a place (MAP-30, MAP-33)', () => {
  it('are one for every region, in the order of the list', () => {
    const regions = regionsAt(vaitu, site) ?? [];
    const names = at(vaitu).features.map(({ properties }) => properties.name);
    expect([...new Set(names)]).toEqual(regions.map(({ name }) => name));
  });

  it('are an area, the areas of a group, the territory, a circle and a point', () => {
    const polygons = (name: string): number => {
      const geometry = named(vaitu, name)?.geometry;
      return geometry?.type === 'MultiPolygon' ? geometry.coordinates.length : 0;
    };
    expect(polygons('xa')).toBe(1);
    expect(polygons('xa-01')).toBe(1);
    expect(polygons('xa-s')).toBe(2);
    expect(polygons('vai')).toBe(2); // Its land and its circle.
    expect(polygons('nuku')).toBe(1);
    expect(named(vaitu, 'xaa')?.geometry).toEqual({ type: 'Point', coordinates: [180.1, 0.2] });
  });

  it('are own, a neighbour or across a border', () => {
    expect(named(vaitu, 'xa-n')?.properties.side).toBe('near');
    expect(named(vaitu, 'xa-01')?.properties.side).toBe('own');
    expect(named(border, 'xb-1')?.properties.side).toBe('across');
  });

  it('have rings that close', () => {
    for (const { geometry } of at(vaitu).features) {
      if (geometry.type !== 'MultiPolygon') continue;
      for (const ring of geometry.coordinates.flat()) expect(ring.at(-1)).toEqual(ring[0]);
    }
  });

  it('have the radius that the user has chosen', () => {
    const width = (km: number): number => {
      const file = {
        ...moana,
        levels: moana.levels.map((level) =>
          level.id === 'koro' ? { ...level, limit: { en: 'Town' } } : level,
        ),
      };
      const where = { ...site, countries: [makeCountry(file, moanaData)] };
      const limits = { levels: { xa: { koro: km } } };
      const shape = shapesOf(regionsAt(vaitu, where, limits) ?? [], where, limits).features.find(
        ({ properties }) => properties.name === 'nuku',
      );
      const bounds = shape && boundsOf({ type: 'FeatureCollection', features: [shape] });
      return bounds ? bounds[3] - bounds[1] : NaN;
    };
    expect(width(40) / width(10)).toBeCloseTo(4, 2);
  });
});

describe('an outline', () => {
  const lines = (name: string): Position[][] => {
    const shape = at(vaitu).features.find(
      ({ properties, geometry }) => properties.name === name && geometry.type === 'MultiLineString',
    );
    return shape?.geometry.type === 'MultiLineString' ? shape.geometry.coordinates : [];
  };

  it('of areas that meet has no border between them (MAP-30)', () => {
    // Two lands that share the line at 180, from 0 to 0.4.
    const onBorder = (line: Position[]): boolean =>
      line.some(([lon], i) => lon === 180 && line[i + 1]?.[0] === 180);
    expect(lines('xa-s').reduce((edges, line) => edges + line.length - 1, 0)).toBe(6);
    expect(lines('xa-s').some(onBorder)).toBe(false);
    expect(lines('xa-01').some(onBorder)).toBe(true);
  });

  it('of an area and its hole is all of both', () => {
    const [one = [], hole = []] = outlineOf([
      [
        [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
        [
          [1, 1],
          [1, 2],
          [2, 2],
          [2, 1],
        ],
      ],
    ]);
    expect([one, hole].map((line) => line.length)).toEqual([5, 5]);
  });
});

describe('of several regions (MAP-31)', () => {
  it('one is its area and its outline', () => {
    const { features } = oneOf(at(vaitu), 'xa-s');
    expect(features.map(({ properties }) => properties.kind)).toEqual(['area', 'line']);
    expect(oneOf(at(vaitu), null).features).toEqual([]);
  });

  it('an always region is every country that has it (MAP-30)', () => {
    const shared = makeCountry({ ...moana, always: okria.always }, moanaData);
    const here = { ...site, countries: [shared] };
    const other = makeCountry(okria, okriaData);
    const none = makeCountry(
      { ...okria, id: 'xc', parent: undefined as never, always: [] },
      okriaData,
    );
    const polygons = (everywhere: (typeof shared)[]): number => {
      const [shape] = oneOf(
        shapesOf(regionsAt(vaitu, here) ?? [], here, {}, everywhere),
        'xp',
      ).features;
      return shape?.geometry.type === 'MultiPolygon' ? shape.geometry.coordinates.length : 0;
    };
    expect(polygons([shared])).toBe(1);
    expect(polygons([shared, other])).toBe(2);
    expect(polygons([shared, none])).toBe(1);
  });
});

describe('a circle', () => {
  it('is as far all around', () => {
    const middle: Position = [10, 60];
    for (const at of circleAround(middle, 25).flat()) {
      expect(kmToPoint({ lat: 60, lon: 10 }, at)).toBeGreaterThan(24.8);
      expect(kmToPoint({ lat: 60, lon: 10 }, at)).toBeLessThan(25.2);
    }
  });
});

it('the bounds are of everything, or none', () => {
  expect(boundsOf({ type: 'FeatureCollection', features: [] })).toBeNull();
  const { features } = at(vaitu);
  expect(boundsOf({ type: 'FeatureCollection', features: features.slice(0, 1) })).toEqual([
    179.5, -0.2, 180.6, 1,
  ]);
});

it('takes the background of both styles from the host the site names (MAP-08, MAP-83)', () => {
  for (const style of [light, dark]) {
    const sources = Object.values(style.sources) as { tiles: string[] }[];
    const urls = [style.glyphs, ...sources.flatMap(({ tiles }) => tiles)];
    expect(new Set(urls.map((url) => new URL(url).host))).toEqual(new Set([MAP_HOST]));
  }
});

describe('a limit’s reach (MAP-36)', () => {
  it('draws a reach as a ring that far from the place, and none for 0', () => {
    const ring = reachOf([10, 60], 25).features[0]?.geometry;
    const first = ring?.type === 'MultiLineString' ? ring.coordinates[0]?.[0] : undefined;
    expect(first && kmToPoint({ lat: 60, lon: 10 }, first)).toBeCloseTo(25, 0);
    expect(reachOf([10, 60], 0).features).toEqual([]);
  });

  it('draws a line to the nearest country as a line and a point where it begins (MAP-24)', () => {
    const kinds = towardsOf([0, 50], [5, 55]).features.map(({ properties }) => properties.kind);
    expect(kinds).toEqual(['line', 'point']);
  });
});
