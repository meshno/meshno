import { describe, expect, it } from 'vitest';
import { standingOf } from './standing';

const FLØYEN = { lat: 60.3975, lon: 5.3245 };

describe('where a running repeater stands (MESH-71 to MESH-75)', () => {
  it('is the advert’s position', () => {
    expect(standingOf(FLØYEN)).toEqual({ place: FLØYEN, from: 'advert' });
  });

  it('is nowhere without one, and the page asks', () => {
    expect(standingOf(null)).toEqual({ place: null, from: 'none' });
  });
});
