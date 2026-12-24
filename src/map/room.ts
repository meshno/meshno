// The padding of a fit (chapter 10): the free area with a margin, within the map's own size.
import type { Free } from './map';

/** What a fit always leaves of the map, px: with less, MapLibre fits nothing and shows 0°, 0°. */
export const LEFT = 48;

/** The free area with a margin, never more than the map has room for. */
export function withRoom(
  { top, right, bottom, left }: Free,
  map: Pick<HTMLElement, 'clientWidth' | 'clientHeight'>,
): Free {
  const room = Math.min(72, innerWidth / 20);
  const [across, down] = [
    shrink(left + room, right + room, map.clientWidth),
    shrink(top + room, bottom + room, map.clientHeight),
  ];
  return { left: across[0], right: across[1], top: down[0], bottom: down[1] };
}

/** Two sides of padding, made smaller together where they leave less than LEFT of the size. */
function shrink(one: number, other: number, size: number): [number, number] {
  const most = Math.max(0, size - LEFT);
  const scale = one + other > most ? most / (one + other) : 1;
  return [Math.floor(one * scale), Math.floor(other * scale)];
}
