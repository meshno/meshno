import type { ArcPolygons, AreasFile } from '../../src/domain/areas.ts';
import type { Arc } from './arcs.ts';

export interface Coded {
  territory?: ArcPolygons;
  areas: Record<string, Record<string, ArcPolygons>>;
}

/** Only the arcs in use, in the order that they are used: it compresses best. */
export function encodeAreas(arcs: Arc[], { territory, areas }: Coded): AreasFile {
  const order = new Map<number, number>();
  const renumber = (polygons: ArcPolygons): ArcPolygons =>
    polygons.map((rings) =>
      rings.map((ring) =>
        ring.map((index) => {
          const arc = index < 0 ? ~index : index;
          const now = order.get(arc) ?? order.size;
          order.set(arc, now);
          return index < 0 ? ~now : now;
        }),
      ),
    );
  const levels = Object.entries(areas).map(([level, codes]) => [
    level,
    Object.fromEntries(Object.entries(codes).map(([code, shape]) => [code, renumber(shape)])),
  ]);
  const outline = territory && renumber(territory);
  return {
    arcs: [...order.keys()].map((index) => encodeArc(arcs[index])),
    ...(outline && { territory: outline }),
    areas: Object.fromEntries(levels) as AreasFile['areas'],
  };
}

function encodeArc(arc: Arc | undefined): number[] {
  let [x, y] = [0, 0];
  return (arc?.points ?? []).flatMap((point) => {
    const step = [point[0] - x, point[1] - y];
    [x, y] = point;
    return step;
  });
}

/** JSON with a line for each entry down to a depth, so that a change is seen where it is. */
export function lines(value: unknown, depth: number): string {
  if (depth === 0 || typeof value !== 'object' || value === null) return JSON.stringify(value);
  const list = Array.isArray(value);
  const inner = Object.entries(value).map(
    ([key, item]) => (list ? '' : `${JSON.stringify(key)}:`) + lines(item, depth - 1),
  );
  return list ? `[\n${inner.join(',\n')}\n]` : `{\n${inner.join(',\n')}\n}`;
}
