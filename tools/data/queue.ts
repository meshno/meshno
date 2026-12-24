/** Gives what costs least first; of equal costs, what was added first. */
export class Queue<T> {
  readonly #heap: { value: T; cost: number; order: number }[] = [];
  #added = 0;

  add(value: T, cost: number): void {
    const entry = { value, cost, order: this.#added++ };
    let at = this.#heap.push(entry) - 1;
    while (at > 0) {
      const up = (at - 1) >> 1;
      const parent = this.#heap[up];
      if (!parent || isBefore(parent, entry)) break;
      this.#heap[at] = parent;
      at = up;
    }
    this.#heap[at] = entry;
  }

  take(): { value: T; cost: number } | undefined {
    const first = this.#heap[0];
    const last = this.#heap.pop();
    if (!first || !last || this.#heap.length === 0) return first;
    let at = 0;
    for (;;) {
      const [left, right] = [this.#heap[2 * at + 1], this.#heap[2 * at + 2]];
      const child = left && right && isBefore(right, left) ? right : left;
      if (!child || isBefore(last, child)) break;
      this.#heap[at] = child;
      at = child === right ? 2 * at + 2 : 2 * at + 1;
    }
    this.#heap[at] = last;
    return first;
  }
}

interface Ranked {
  cost: number;
  order: number;
}

const isBefore = (a: Ranked, b: Ranked): boolean =>
  a.cost < b.cost || (a.cost === b.cost && a.order < b.order);
