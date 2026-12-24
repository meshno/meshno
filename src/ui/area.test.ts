import { describe, expect, it } from 'vitest';
import { square } from '../../test/invented';
import type { Shapes } from '../map/shapes';
import { drawingOf, HEIGHT, WIDTH } from './area';

const shapesOf = (...geometries: Shapes['features'][number]['geometry'][]): Shapes => ({
  type: 'FeatureCollection',
  features: geometries.map((geometry) => ({
    type: 'Feature',
    properties: { name: 'x', side: 'own', kind: 'area', ground: true },
    geometry,
  })),
});
const inView = ([x, y]: [number, number]): boolean => x >= 0 && x <= WIDTH && y >= 0 && y <= HEIGHT;

describe('a region drawn small (CHAN-47)', () => {
  it('is nothing without ground', () => {
    expect(drawingOf(shapesOf(), [], null)).toBeNull();
  });

  it('has the region and the place in view, with room round them', () => {
    const area = shapesOf({ type: 'MultiPolygon', coordinates: square(10, 60, 11, 60.5) });
    const drawing = drawingOf(area, square(9, 59, 12, 61), { lat: 60.6, lon: 10.5 });
    const corners = [...(drawing?.areas.matchAll(/[ML]([\d.]+) ([\d.]+)/g) ?? [])].map(
      ([, x, y]): [number, number] => [Number(x), Number(y)],
    );
    expect(corners).toHaveLength(5);
    expect(corners.every(inView)).toBe(true);
    expect(drawing?.place && inView(drawing.place)).toBe(true);
    expect(drawing?.land).toMatch(/^M.+Z$/);
  });

  it('shows a point with room round it', () => {
    const drawing = drawingOf(shapesOf({ type: 'Point', coordinates: [10, 60] }), [], null);
    expect(drawing?.points).toEqual([[WIDTH / 2, HEIGHT / 2]]);
  });
});
