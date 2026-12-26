// What `Why regions` shows on the map (UI-90): the card asks for a demo, and the simulated mesh
// (`simulated.ts`) plays it and says how it goes.
export type Demo =
  /** A message to a region, or to none. */
  | { kind: 'reach'; region: string | null }
  /** A direct message among many others, each to its own region, or on a mesh without regions. */
  | { kind: 'trip'; hasRegions: boolean }
  /** One without a region, with the hop limit or without. */
  | { kind: 'limit'; isLimited: boolean };

export interface Result {
  /** How many times it was repeated: once by each repeater, of one message. */
  repeated: number;
  /** Of all who sent it together, ms. */
  airtime: number;
  /** The copies lost as two were sent at once. */
  collisions: number;
}

/** How a direct message goes. */
export interface Going {
  /** How many hops it has made, of how many. */
  hops: number;
  of: number;
  end: 'arrived' | 'lost' | null;
}

class Demos {
  /** Whose `examples.story` it begins at; null while the page is not open. */
  country = $state<string | null>(null);
  /** The mesh is on the map. */
  isReady = $state(false);
  going = $state.raw<Going | null>(null);
  /** Asked for last: a new one each time, so that the same again plays again. */
  now = $state.raw<Demo | null>(null);
  /** How it goes so far. */
  result = $state.raw<Result>({ repeated: 0, airtime: 0, collisions: 0 });
  /** The countries it has come to beside its own. */
  abroad = $state.raw<string[]>([]);
  /** What the other button of a pair comes to. */
  other = $state.raw<Result | null>(null);
  isOver = $state(false);

  reset(): void {
    this.country = null;
    this.isReady = false;
    this.going = null;
    this.now = null;
  }
}

export const demos = new Demos();
