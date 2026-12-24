// What a run says of its pace: the time left, from how long each exchange has taken so far (MESH-69).

/**
 * About how many seconds are left for `remaining` exchanges, from the times the answered ones took,
 * ms; rounded as it is said (to 1 s under 10, 5 s under 60, else 10 s). Null before one is known.
 */
export function secondsLeft(took: readonly number[], remaining: number): number | null {
  if (took.length === 0 || remaining <= 0) return null;
  const seconds = (took.reduce((sum, ms) => sum + ms, 0) / took.length / 1000) * remaining;
  const step = seconds < 10 ? 1 : seconds < 60 ? 5 : 10;
  return Math.max(1, Math.round(seconds / step) * step);
}
