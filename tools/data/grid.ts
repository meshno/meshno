import type { Point } from './planar.ts';

const CELL = 500;

export function* cellsIn(west: number, south: number, east: number, north: number) {
  for (let x = Math.floor(west / CELL); x <= Math.floor(east / CELL); x++) {
    for (let y = Math.floor(south / CELL); y <= Math.floor(north / CELL); y++)
      yield x * 2 ** 20 + y;
  }
}

/** The cells that an edge may be in. A long edge is taken in parts. */
export function cellsOf(a: Point, b: Point): Set<number> {
  const parts = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / CELL) || 1;
  const at = (i: 0 | 1, part: number): number => a[i] + ((b[i] - a[i]) * part) / parts;
  const cells = new Set<number>();
  for (let part = 0; part < parts; part++) {
    const [x, y, u, v] = [at(0, part), at(1, part), at(0, part + 1), at(1, part + 1)];
    for (const cell of cellsIn(Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v))) {
      cells.add(cell);
    }
  }
  return cells;
}

export function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
