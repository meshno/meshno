// Parts of a sea from several sources do not meet quite, nor does it end quite at a country's outer
// limit. So there the edge of the sea is moved out: over the next part, or beyond the limit.
import { Cover } from './cover.ts';
import { cellsIn, cellsOf, push } from './grid.ts';
import { Locator } from './overlay.ts';
import { distance, keyOf, METRES, narrowing, type Edge, type Point } from './planar.ts';

const SEAM_M = 5;
const LIMIT_M = 200;
const BEYOND_M = 300;

type Move = [x: number, y: number];

/**
 * `sea` has the sea on one side of each edge. Its edges along land stay, but for necks of land less
 * than SEAM_M wide, and land within LIMIT_M of both the sea and the limit.
 */
export function widenSea(sea: Edge[], country: Edge[]): Edge[] {
  const isSea = new Cover(sea);
  const inCountry = new Locator(country);
  const isNearLimit = nearness(country.filter(({ left, right }) => !left || !right));
  const moves = new Map<number, Move>();
  for (const edge of sea) {
    const middle: Point = [(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2];
    const out = (metres: number): Move => outwards(edge, metres);
    const at = ([x, y]: Move): Point => [middle[0] + x, middle[1] + y];
    let move: Move;
    if (isSea.holds(...at(out(SEAM_M)))) move = out(SEAM_M);
    else if (isNearLimit(middle) && inCountry.at(...at(out(BEYOND_M))) === '') move = out(BEYOND_M);
    else continue;
    for (const key of [keyOf(edge.a), keyOf(edge.b)]) {
      const other = moves.get(key) ?? [0, 0];
      moves.set(key, Math.hypot(...move) > Math.hypot(...other) ? move : other);
    }
  }
  const moved = (point: Point): Point => {
    const [x, y] = moves.get(keyOf(point)) ?? [0, 0];
    return [Math.round(point[0] + x), Math.round(point[1] + y)];
  };
  return sea.map((edge) => ({ ...edge, a: moved(edge.a), b: moved(edge.b) }));
}

/** Square to the edge, to the side without sea. */
function outwards({ a, b, left }: Edge, metres: number): Move {
  const scale = narrowing(a[1]);
  const dx = (b[0] - a[0]) * scale;
  const dy = b[1] - a[1];
  const share = (metres / METRES / Math.hypot(dx, dy)) * (left === '' ? -1 : 1);
  return [(dy * share) / scale, -dx * share];
}

function nearness(edges: Edge[]): (point: Point) => boolean {
  const grid = new Map<number, Edge[]>();
  for (const edge of edges) for (const cell of cellsOf(edge.a, edge.b)) push(grid, cell, edge);
  return (point) => {
    const tall = LIMIT_M / METRES;
    const wide = tall / narrowing(point[1]);
    const [x, y] = point;
    return [...cellsIn(x - wide, y - tall, x + wide, y + tall)].some((cell) =>
      grid.get(cell)?.some(({ a, b }) => distance(point, a, b) < LIMIT_M),
    );
  };
}
