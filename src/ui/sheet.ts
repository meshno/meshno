// A phone's sheet as a finger moves it (UI-03): it follows, holds back past its ends, and settles
// on the height nearest where a flick would carry it.

/** How far a flick carries on, in ms of its speed at the end. */
const CARRY_MS = 160;
/** How much of a move past an end is followed. */
const GIVE = 0.3;

/** The height it settles on, of those it has, after a drag that ended at `height` going `speed` px/ms upwards. */
export function settle(height: number, speed: number, heights: number[]): number {
  const carried = height + speed * CARRY_MS;
  return heights.reduce((best, one) =>
    Math.abs(one - carried) < Math.abs(best - carried) ? one : best,
  );
}

/** Past its lowest and highest it moves less than the finger. */
export function held(height: number, lowest: number, highest: number): number {
  if (height > highest) return highest + (height - highest) * GIVE;
  if (height < lowest) return lowest - (lowest - height) * GIVE;
  return height;
}

/**
 * The speed when it is let go at `now`, in px/ms upwards, from the points of the last tenth of a
 * second; a slow page that delivers them further apart than that still gives the last two. A
 * finger held still sends none, so one that rests before it lets go has none.
 */
export function speedOf(points: { y: number; at: number }[], now: number): number {
  const last = points.at(-1);
  if (!last || now - last.at > 100) return 0;
  const first = points.find(({ at }) => now - at <= 100 && at < last.at) ?? points.at(-2);
  if (!first || last.at === first.at) return 0;
  return (first.y - last.y) / (last.at - first.at);
}
