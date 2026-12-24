// How busy the air is at each node of the simulated mesh: the part of about the last minute in
// which it hears someone send, or sends itself, and the part it sends itself.

/** How long back it looks, ms: what is older fades out rather than being cut off. */
const WINDOW = 60_000;

/** The part of the time that something is on, the latest counting the most. */
class Share {
  #value = 0;
  #at = 0;
  /** How many are on. */
  #on = 0;

  at(now: number): number {
    const kept = Math.exp((this.#at - now) / WINDOW);
    const value = this.#value * kept + (this.#on > 0 ? 1 - kept : 0);
    // Soon after the start there is less than a window to look back on.
    const looked = 1 - Math.exp(-now / WINDOW);
    return looked > 0 ? value / looked : 0;
  }

  change(by: 1 | -1, now: number): void {
    const kept = Math.exp((this.#at - now) / WINDOW);
    this.#value = this.#value * kept + (this.#on > 0 ? 1 - kept : 0);
    this.#at = now;
    this.#on += by;
  }
}

export class Air {
  readonly #busy: Share[];
  readonly #own: Share[];
  readonly #hearers: (index: number) => readonly number[];

  constructor(count: number, hearers: (index: number) => readonly number[]) {
    this.#busy = Array.from({ length: count }, () => new Share());
    this.#own = Array.from({ length: count }, () => new Share());
    this.#hearers = hearers;
  }

  /** A node begins to send, or ends. */
  change(index: number, isSending: boolean, now: number): void {
    const by = isSending ? 1 : -1;
    this.#own[index]?.change(by, now);
    for (const node of [index, ...this.#hearers(index)]) this.#busy[node]?.change(by, now);
  }

  busy(index: number, now: number): number {
    return this.#busy[index]?.at(now) ?? 0;
  }

  own(index: number, now: number): number {
    return this.#own[index]?.at(now) ?? 0;
  }
}
