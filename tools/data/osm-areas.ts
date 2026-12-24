// Areas and the coast from OpenStreetMap, as edges. What is not whole is refused, and never mended.
import { push } from './grid.ts';
import { readOsm, type Relation, type Source, type Tags } from './osm.ts';
import { Locator, type Laid } from './overlay.ts';
import { EdgeSet, keyOf, round, type Edge, type Point, type Shape } from './planar.ts';

export const LAND = 'land';
export const WATER = 'water';

export interface OsmArea {
  tags: Tags;
  shape: Shape;
}

/** The areas that are asked for, and the coast, with the land to its left. */
export function readShapes(
  source: Source,
  isWanted: (tags: Tags) => boolean,
): { areas: OsmArea[]; coast: Edge[] } {
  const relations: Relation[] = [];
  readOsm(source, {
    relation: (relation) => {
      if (isWanted(relation.tags)) relations.push(relation);
    },
  });
  const wanted = new Set(relations.flatMap(({ members }) => members.map(({ id }) => id)));
  const ways = new Map<number, number[]>();
  const coast: number[][] = [];
  readOsm(source, {
    way: ({ id, tags, nodes }) => {
      if (wanted.has(id)) ways.set(id, nodes);
      if (tags.get('natural') === 'coastline') coast.push(nodes);
    },
  });
  const needed = new Set([...ways.values(), ...coast].flat());
  const points = new Map<number, Point>();
  readOsm(source, {
    node: ({ id, lon, lat }) => {
      if (needed.has(id)) points.set(id, round(lon, lat));
    },
  });
  const pointsOf = (nodes: number[]): Point[] =>
    nodes.map((id) => {
      const point = points.get(id);
      if (!point) throw new Error(`node ${String(id)} is missing`);
      return point;
    });
  // It takes out edges without length, which come of rounding.
  const coastEdges = new EdgeSet();
  for (const nodes of coast) {
    const line = pointsOf(nodes);
    line.slice(1).forEach((b, i) => {
      coastEdges.add({ a: line[i] ?? b, b, left: LAND, right: WATER });
    });
  }
  return {
    areas: relations.map((relation) => ({
      tags: relation.tags,
      shape: shapeOf(relation, ways).map((rings) => rings.map(pointsOf)),
    })),
    coast: coastEdges.list(),
  };
}

/** Rings of node ids. Which polygon a hole is in does not matter for edges. */
function shapeOf(relation: Relation, ways: Map<number, number[]>): number[][][] {
  const ringsIn = (role: string): number[][] =>
    ringsOf(
      relation.members.filter((member) => member.type === 'way' && member.role === role),
      ways,
      relation,
    );
  const other = relation.members.find(
    ({ type, role }) => type === 'way' && role !== 'outer' && role !== 'inner',
  );
  if (other) throw new Error(`${nameOf(relation)}: a way is neither outer nor inner`);
  const [first, ...others] = ringsIn('outer');
  if (!first) throw new Error(`${nameOf(relation)}: no outer ring`);
  return [[first, ...ringsIn('inner')], ...others.map((ring) => [ring])];
}

/**
 * Without the last node, which is the first again. A way that ends where it starts is a ring, and
 * each end of another has to be that of one other.
 */
function ringsOf(
  members: Relation['members'],
  ways: Map<number, number[]>,
  relation: Relation,
): number[][] {
  const found = members.map(({ id }) => {
    const nodes = ways.get(id);
    if (!nodes) throw new Error(`${nameOf(relation)}: way ${String(id)} is missing`);
    return nodes;
  });
  const byEnd = new Map<number, number[][]>();
  for (const way of found.filter((nodes) => nodes[0] !== nodes.at(-1))) {
    for (const end of [way[0] ?? 0, way.at(-1) ?? 0]) push(byEnd, end, way);
  }
  for (const [node, here] of byEnd) {
    if (here.length !== 2) throw new Error(`${nameOf(relation)}: is open at node ${String(node)}`);
  }
  const unused = new Set(found);
  return found.flatMap((way) => {
    if (!unused.delete(way)) return [];
    const ring = way.slice(0, -1);
    for (let end = way.at(-1) ?? 0; end !== ring[0];) {
      const next = byEnd.get(end)?.find((other) => unused.has(other));
      if (!next) throw new Error(`${nameOf(relation)}: is open at node ${String(end)}`);
      unused.delete(next);
      const onward = next[0] === end ? next : next.toReversed();
      ring.push(...onward.slice(0, -1));
      end = onward.at(-1) ?? 0;
    }
    return [ring];
  });
}

const nameOf = ({ id, tags }: Relation): string =>
  `relation ${String(id)}, ${tags.get('name') ?? ''}`;

/**
 * The pieces that are inside, with land or water beside them by the set `coast`. The coast ends where
 * the extract does, so what it says where it is laid is not to be relied on. It only says that its
 * left is one step further into land than its right. The steps are counted from piece to piece: to
 * those that meet without a coast, and to the next ones to the west and east. What most of the coast
 * has beside its land is water; what is above that is land, also where the source has land on land.
 * Stops where two ways to count differ, as the coast is broken there.
 */
export function landAndWater(
  laid: Laid[],
  coast: number,
  isInside: (sides: string[]) => boolean,
): Laid[] {
  const inside = laid.filter(({ left, right }) => isInside(left) || isInside(right));
  const steps = inside.map(({ left, right }) =>
    left[coast] === right[coast] ? 0 : left[coast] === LAND ? 1 : -1,
  );
  const links = linksBetween(inside, steps, isInside);
  const depths: number[] = [];
  inside.forEach((start, first) => {
    if (depths[first] !== undefined) return;
    const joined = [first];
    depths[first] = 0;
    for (const i of joined) {
      for (const { to, deeper } of links[i] ?? []) {
        const depth = (depths[i] ?? 0) + deeper;
        depths[to] ??= (joined.push(to), depth);
        if (depths[to] !== depth) throw new Error(`the coast is broken near ${start.a.join()}`);
      }
    }
    const sidesOf = (i: number): [number, number] => {
      const left = depths[i] ?? 0;
      return [left, left - (steps[i] ?? 0)];
    };
    const water = mostCommon(
      joined.filter((i) => steps[i] !== 0).map((i) => Math.min(...sidesOf(i))),
    );
    if (water === undefined) throw new Error(`no coast can be reached from ${start.a.join()}`);
    for (const i of joined) {
      const [left, right] = sidesOf(i).map((depth) => (depth > water ? LAND : WATER));
      const piece = inside[i];
      if (!piece || !left || !right) continue;
      piece.left[coast] = left;
      piece.right[coast] = right;
    }
  });
  return inside;
}

function mostCommon(numbers: number[]): number | undefined {
  const counts = new Map<number, number>();
  for (const number of numbers) counts.set(number, (counts.get(number) ?? 0) + 1);
  return [...counts].sort(([, m], [, n]) => n - m)[0]?.[0];
}

interface Link {
  to: number;
  /** How much further into land the left of the other is. */
  deeper: number;
}

function linksBetween(
  pieces: Laid[],
  steps: number[],
  isInside: (sides: string[]) => boolean,
): Link[][] {
  const links = pieces.map((): Link[] => []);
  const link = (i: number, j: number, deeper: number): void => {
    links[i]?.push({ to: j, deeper });
    links[j]?.push({ to: i, deeper: -deeper });
  };
  const onCoast = new Set<number>();
  pieces.forEach(({ a, b }, i) => {
    if (steps[i] !== 0) onCoast.add(keyOf(a)).add(keyOf(b));
  });
  const firstAt = new Map<number, number>();
  pieces.forEach(({ a, b }, i) => {
    for (const end of [keyOf(a), keyOf(b)]) {
      if (onCoast.has(end)) continue;
      const first = firstAt.get(end);
      if (first === undefined) firstAt.set(end, i);
      else link(first, i, 0);
    }
  });
  // To the west, and with everything turned around to the east. Each face is the number of a piece,
  // doubled, with one more for its right.
  for (const turn of [1, -1]) {
    const turned = ([x, y]: Point): Point => [turn * x, turn * y];
    const locator = new Locator(
      pieces.map(({ a, b }, i) => {
        return { a: turned(a), b: turned(b), left: String(2 * i), right: String(2 * i + 1) };
      }),
    );
    pieces.forEach(({ a, b, left, right }, i) => {
      const { x, y, isLeft } = beside(turned(a), turned(b));
      const face = isInside(isLeft ? left : right) ? locator.at(x, y) : '';
      if (face === '') return;
      const next = Math.floor(Number(face) / 2);
      const rightStep = (piece: number, isRight: boolean): number =>
        isRight ? (steps[piece] ?? 0) : 0;
      link(i, next, rightStep(next, Number(face) % 2 === 1) - rightStep(i, !isLeft));
    });
  }
  return links;
}

/** Edges that do not agree with the next edge to the west on what is between them. */
export function disagreeing(edges: Edge[]): Edge[] {
  const locator = new Locator(edges);
  return edges.filter(({ a, b, left, right }) => {
    const { x, y, isLeft } = beside(a, b);
    return locator.at(x, y) !== (isLeft ? left : right);
  });
}

const SMALL = 1e-4;

/** A place just to the west of an edge, or above it if it lies flat, and the side that it is on. */
function beside(a: Point, b: Point): { x: number; y: number; isLeft: boolean } {
  const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return a[1] === b[1]
    ? { x, y: y + SMALL, isLeft: b[0] > a[0] }
    : { x: x - SMALL, y, isLeft: b[1] > a[1] };
}
