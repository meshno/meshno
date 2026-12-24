import { holdsPoint } from './arcs.ts';
import { distance, METRES, narrowing, type Point, type Ring } from './planar.ts';
import { Queue } from './queue.ts';

type Box = readonly [west: number, south: number, east: number, north: number];

/** Longer rings take too long to look through, and are hardly ever thin. */
const LONGEST = 1000;

/** Whether every place in a ring is nearer its edge than `metres`. */
export function isThin(ring: Ring, metres: number): boolean {
  if (ring.length > LONGEST) return false;
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const boxes = new Queue<Box>();
  let deepest = -Infinity;
  const look = (box: Box): void => {
    const [west, south, east, north] = box;
    const depth = depthOf([(west + east) / 2, (south + north) / 2], ring);
    deepest = Math.max(deepest, depth);
    // Nothing in the box is deeper than this.
    const most = depth + (Math.hypot((east - west) * narrowing(south), north - south) / 2) * METRES;
    if (most >= metres) boxes.add(box, -most);
  };
  look([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  for (let next = boxes.take(); next && deepest < metres; next = boxes.take()) {
    const [west, south, east, north] = next.value;
    const x = (west + east) / 2;
    const y = (south + north) / 2;
    look([west, south, x, y]);
    look([x, south, east, y]);
    look([west, y, x, north]);
    look([x, y, east, north]);
  }
  return deepest < metres;
}

/** Metres to the edge, below 0 outside. */
function depthOf(point: Point, ring: Ring): number {
  let nearest = Infinity;
  ring.forEach((b, i) => {
    nearest = Math.min(nearest, distance(point, ring.at(i - 1) ?? b, b));
  });
  return holdsPoint(ring, point) ? nearest : -nearest;
}
