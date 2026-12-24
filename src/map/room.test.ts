import { describe, expect, it, vi } from 'vitest';
import { LEFT, withRoom } from './room';

vi.stubGlobal('innerWidth', 400);
const free = { top: 0, right: 0, bottom: 0, left: 0 };

describe('the padding of a fit', () => {
  it('is the free area and a margin, where the map has room', () => {
    expect(withRoom({ ...free, bottom: 300 }, { clientWidth: 400, clientHeight: 800 })).toEqual({
      top: 20,
      right: 20,
      bottom: 320,
      left: 20,
    });
  });

  it('always leaves some of the map, so that a fit never fails to 0°, 0°', () => {
    // A phone's sheet measured before the map had its size, or a desktop card on a narrow map.
    for (const [padding, size] of [
      [
        { ...free, bottom: 700 },
        { clientWidth: 400, clientHeight: 600 },
      ],
      [
        { ...free, left: 540 },
        { clientWidth: 412, clientHeight: 839 },
      ],
      [free, { clientWidth: 0, clientHeight: 0 }],
    ] as const) {
      const room = withRoom(padding, size);
      expect(size.clientWidth - room.left - room.right).toBeGreaterThanOrEqual(
        Math.min(LEFT, size.clientWidth),
      );
      expect(size.clientHeight - room.top - room.bottom).toBeGreaterThanOrEqual(
        Math.min(LEFT, size.clientHeight),
      );
      expect(Object.values(room).every((side) => side >= 0)).toBe(true);
    }
  });

  it('keeps the sides in proportion as it shrinks them', () => {
    const room = withRoom({ ...free, bottom: 700 }, { clientWidth: 400, clientHeight: 600 });
    expect(room.bottom).toBeGreaterThan(room.top * 30);
  });
});
