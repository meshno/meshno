// How a packet moves along the path, by time alone, so that the map only draws it (MAP-54, MAP-91).
// `s` is how far along the path it is, from the companion (0) to the repeater (1).

/** Back home from the repeater, ms. */
const BACK_MS = 1400;
/** Gone where it stopped, ms. */
const FADE_MS = 1200;

type Phase =
  | { kind: 'out'; from: number; ms: number }
  | { kind: 'back'; from: number; ms: number }
  | { kind: 'fade'; from: number; s: number };

const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export class PacketMotion {
  #phase: Phase | null = null;
  /** A sending that goes while an answer is still coming back: its packet starts when that is home. */
  #next: number | null = null;
  /** An answer that came before the packet reached the repeater: it turns there, not before. */
  #isAnswered = false;

  /** A sending goes, its packet reaching the repeater in `ms`, where it waits for its answer. */
  out(now: number, ms: number): void {
    if (this.#isAnswered || (this.#phase?.kind === 'back' && now < this.backEnds())) {
      this.#next = ms;
      return;
    }
    this.#phase = { kind: 'out', from: now, ms: Math.max(ms, 1) };
  }

  /** Its answer: back from the repeater, once the packet is there. */
  back(now: number): void {
    const phase = this.#phase;
    if (!phase || phase.kind === 'fade') return;
    this.#next = null;
    if (phase.kind === 'out' && now < phase.from + phase.ms) {
      this.#isAnswered = true;
      return;
    }
    if (phase.kind === 'out') this.#phase = { kind: 'back', from: now, ms: BACK_MS };
  }

  /** Unanswered or given up: it fades where it is, saying nothing of where it was lost. */
  stop(now: number): void {
    const s = this.#s(now);
    this.#next = null;
    this.#isAnswered = false;
    this.#phase = s === null ? null : { kind: 'fade', from: now, s };
  }

  /** When an answer under way is home. */
  backEnds(): number {
    const phase = this.#phase;
    return phase?.kind === 'back' ? phase.from + phase.ms : -Infinity;
  }

  /** Where it is, how seen, and whether it waits for its answer; null when there is none. */
  at(now: number): { s: number; opacity: number; isWaiting: boolean } | null {
    this.#advance(now);
    const phase = this.#phase;
    if (!phase) return null;
    const s = this.#s(now) ?? 0;
    if (phase.kind === 'fade')
      return { s, opacity: Math.max(1 - (now - phase.from) / FADE_MS, 0), isWaiting: false };
    return { s, opacity: 1, isWaiting: phase.kind === 'out' && now >= phase.from + phase.ms };
  }

  /** Whether frames are needed: it moves, waits or fades (MAP-60). */
  isBusy(now: number): boolean {
    return this.at(now) !== null;
  }

  /**
   * At the repeater, an early answer turns it; an answer home ends it, or starts the sending that
   * waited; a fade ends.
   */
  #advance(now: number): void {
    const phase = this.#phase;
    if (phase?.kind === 'out' && this.#isAnswered && now >= phase.from + phase.ms) {
      this.#isAnswered = false;
      this.#phase = { kind: 'back', from: phase.from + phase.ms, ms: BACK_MS };
      this.#advance(now);
    } else if (phase?.kind === 'back' && now >= phase.from + phase.ms) {
      const next = this.#next;
      this.#next = null;
      this.#phase = next === null ? null : { kind: 'out', from: phase.from + phase.ms, ms: next };
    } else if (phase?.kind === 'fade' && now >= phase.from + FADE_MS) {
      this.#phase = null;
    }
  }

  #s(now: number): number | null {
    const phase = this.#phase;
    if (!phase) return null;
    if (phase.kind === 'fade') return phase.s;
    const t = Math.min(Math.max((now - phase.from) / phase.ms, 0), 1);
    return phase.kind === 'out' ? easeInOut(t) : 1 - easeInOut(t);
  }
}
