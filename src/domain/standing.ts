// Where a running repeater stands: the position in its advert; where it has none, the page asks
// (chapter 07, "Where it stands", MESH-71 to MESH-76). The stored position is not read.
import type { Place } from './geo';

export interface Standing {
  /** Null: the page asks where it stands, and nothing can be sent until it knows (MESH-75). */
  place: Place | null;
  /** Where `place` came from. */
  from: 'advert' | 'none';
}

export const standingOf = (advert: Place | null): Standing => ({
  place: advert,
  from: advert ? 'advert' : 'none',
});
