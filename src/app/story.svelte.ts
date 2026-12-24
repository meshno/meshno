// The story of `Why regions` (UI-90): which step it is at, for the card, and what the map found, which
// the card says. The map tells it (`teller.ts`).

export const STEPS = [
  'companion',
  'repeater',
  'flood',
  'far',
  'region',
  'choose',
  'gap',
  'end',
] as const;
export type StoryStep = (typeof STEPS)[number];

/** A region the message can be sent to. */
export interface Reach {
  region: string;
  name: string;
}

class Story {
  /** Told now; else the page is read, and the mesh runs by itself. */
  isOn = $state(true);
  at = $state(0);
  /** With less motion asked for it is a step at a time, by buttons; else it plays by itself. */
  readonly isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
  isPaused = $state(false);
  /** The map has shown what there is to a step. */
  isShown = $state(false);
  /** Where it begins, and the region of its second message. */
  place = $state('');
  region = $state('');
  /** How many repeaters pass on the message without a region, and with; null before it is known. */
  everywhere = $state<number | null>(null);
  within = $state<number | null>(null);
  /** How many have done so by now, at the steps where it spreads. */
  repeated = $state(0);
  /** The countries it has come to beside its own, as it does. */
  reached = $state.raw<string[]>([]);
  /** The one furthest off that passed it on: its name, how far, and how many passed it on before. */
  far = $state.raw<{ name: string; km: number; hops: number } | null>(null);
  /** One without regions: its name, the region it does not carry, and who passes on with it. */
  gap = $state.raw<{ name: string; region: string; all: number } | null>(null);
  /** It has been given its regions, and the message goes on. */
  isMended = $state(false);
  /** How far it can be sent, the smallest region first, and which it is sent to. */
  reaches = $state.raw<Reach[]>([]);
  choice = $state(0);

  get step(): StoryStep {
    return STEPS[this.at] ?? 'companion';
  }

  /** It plays, over the whole map: until its end, which has buttons. */
  get isMovie(): boolean {
    return this.isOn && !this.isStill && this.step !== 'end';
  }

  goTo(at: number): void {
    this.isPaused = false;
    this.isShown = false;
    this.at = Math.min(Math.max(at, 0), STEPS.length - 1);
  }

  reset(): void {
    this.isOn = true;
    this.goTo(0);
    this.repeated = 0;
  }
}

export const story = new Story();
