import { holdsPoint, type Arc } from './arcs.ts';
import { cellsIn, cellsOf, push } from './grid.ts';
import { distance, keyOf, METRES, narrowing, ringArea, type Point } from './planar.ts';
import { isThin } from './thin.ts';

/**
 * Leaves out islets, and pools of the sea, where every place is within `thin` metres of the coast,
 * if land of the same area that is kept is within `near` metres. The largest are kept first. Ground of
 * another area inside an islet goes with it.
 */
export function withoutIslets(
  arcs: Arc[],
  { sea, thin, near }: { sea: string; thin: number; near: number },
): Arc[] {
  const landOf = ({ left, right }: Arc): string | null =>
    left === sea ? right : right === sea ? left : null;
  const sized = arcs
    .filter((arc) => isRing(arc) && landOf(arc) && isThin(arc.points.slice(1), thin))
    .map((arc) => ({ arc, area: Math.abs(ringArea(arc.points.slice(1))) }))
    .sort((a, b) => b.area - a.area);
  const thinArcs = new Set(sized.map(({ arc }) => arc));
  const grid = new Map<number, { point: Point; land: string }[]>();
  const keep = (arc: Arc): void => {
    const land = landOf(arc);
    if (!land) return;
    for (const point of arc.points) {
      for (const cell of cellsOf(point, point)) push(grid, cell, { point, land });
    }
  };
  for (const arc of arcs) if (!thinArcs.has(arc)) keep(arc);
  for (const { arc } of sized) {
    const [point] = arc.points;
    if (!point || isNear(point, landOf(arc), grid, near)) continue;
    keep(arc);
    thinArcs.delete(arc);
  }
  const gone = [...thinArcs].map(({ points }) => points.slice(1));
  const isInGone = (arc: Arc): boolean => {
    const [point] = arc.points;
    if (!point || !isRing(arc) || landOf(arc)) return false;
    return gone.some((ring) => holdsPoint(ring, point));
  };
  const left = arcs.filter((arc) => !thinArcs.has(arc) && !isInGone(arc));
  const fragments = fragmentsOf(left, new Set([...thinArcs].flatMap(endsOf)), {
    sea,
    thin,
  });
  return left.filter((arc) => !fragments.has(arc));
}

/**
 * Where the coast of an islet touches itself it is cut into rings and what is between them. That goes
 * with the rings: arcs joined at their ends, one of which a ring had, that are too near each other
 * to be more than thin.
 */
function fragmentsOf(
  arcs: Arc[],
  ringEnds: Set<number>,
  { sea, thin }: { sea: string; thin: number },
): Set<Arc> {
  const byEnd = new Map<number, Arc[]>();
  for (const arc of arcs) for (const end of endsOf(arc)) push(byEnd, end, arc);
  const fragments = new Set<Arc>();
  const seen = new Set<Arc>();
  for (const start of arcs) {
    if (seen.has(start)) continue;
    const joined = new Set([start]);
    for (const arc of joined) {
      seen.add(arc);
      for (const end of endsOf(arc)) for (const next of byEnd.get(end) ?? []) joined.add(next);
    }
    const all = [...joined];
    if (!all.flatMap(endsOf).some((end) => ringEnds.has(end))) continue;
    if (all.some(({ left, right }) => left !== sea && right !== sea)) continue;
    const points = all.flatMap((arc) => arc.points);
    const [first] = points;
    if (first && points.every((point) => distance(first, point, point) < thin)) {
      for (const arc of all) fragments.add(arc);
    }
  }
  return fragments;
}

const endsOf = ({ points }: Arc): number[] =>
  [points.slice(0, 1), points.slice(-1)].flat().map(keyOf);

function isRing({ points }: Arc): boolean {
  const [first, last] = [points[0], points.at(-1)];
  return first !== undefined && last !== undefined && keyOf(first) === keyOf(last);
}

function isNear(
  from: Point,
  land: string | null,
  grid: Map<number, { point: Point; land: string }[]>,
  metres: number,
): boolean {
  const [x, y] = from;
  const tall = metres / METRES;
  const wide = tall / narrowing(y);
  return [...cellsIn(x - wide, y - tall, x + wide, y + tall)].some((cell) =>
    grid.get(cell)?.some((to) => to.land === land && distance(from, to.point, to.point) <= metres),
  );
}
