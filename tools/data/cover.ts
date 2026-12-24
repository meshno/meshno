import { push } from './grid.ts';
import { keyOf, type Edge, type Point } from './planar.ts';

const BAND = 500;

interface Piece {
  a: Point;
  b: Point;
  /** How many more areas there are to its left than to its right. */
  step: number;
}

/** Areas that may overlap, taken as one. A point is covered if any holds it. */
export class Cover {
  readonly #pieces = new Map<string, Piece>();
  readonly #bands = new Map<number, Piece[]>();

  /** Each has an area on one side. */
  constructor(edges: Edge[]) {
    for (const { a, b, left } of edges) {
      const forward = keyOf(a) < keyOf(b);
      const [from, to] = forward ? [a, b] : [b, a];
      const key = pieceKey(from, to);
      const piece = this.#pieces.get(key) ?? { a: from, b: to, step: 0 };
      piece.step += (left === '') === forward ? -1 : 1;
      this.#pieces.set(key, piece);
    }
    for (const piece of this.#pieces.values()) {
      const [low, high] = [piece.a[1], piece.b[1]].sort((p, q) => p - q);
      for (let band = bandOf(low ?? 0); band <= bandOf(high ?? 0); band++) {
        push(this.#bands, band, piece);
      }
    }
  }

  get edges(): Piece[] {
    return [...this.#pieces.values()].filter(({ step }) => step !== 0);
  }

  holds(x: number, y: number): boolean {
    return this.#depth(x, y) > 0;
  }

  /** What is to the left and right of an edge that crosses none, with `a` before `b`. */
  sides(a: Point, b: Point): [left: string, right: string] {
    const piece = this.#pieces.get(pieceKey(a, b));
    // To the west of the edge, or above it if it lies flat, which is to its left.
    const depth = this.#depth((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, piece);
    const step = piece?.step ?? 0;
    const [left, right] = b[1] >= a[1] ? [depth, depth - step] : [depth + step, depth];
    return [nameOf(left), nameOf(right)];
  }

  /** How many areas hold a point: the steps of the edges to the west of it. */
  #depth(x: number, y: number, except?: Piece): number {
    let depth = 0;
    for (const piece of this.#bands.get(bandOf(y)) ?? []) {
      const { a, b, step } = piece;
      if (a[1] > y === b[1] > y || piece === except) continue;
      const low = b[1] > a[1] ? a : b;
      if (low[0] + (y - low[1]) * ((b[0] - a[0]) / (b[1] - a[1])) >= x) continue;
      depth += b[1] > a[1] ? -step : step;
    }
    return depth;
  }
}

const bandOf = (y: number): number => Math.floor(y / BAND);
const pieceKey = (a: Point, b: Point): string => `${String(keyOf(a))} ${String(keyOf(b))}`;
const nameOf = (depth: number): string => (depth > 0 ? 'covered' : '');
