// The site's curve, `cubic-bezier(0.2, 0.8, 0.2, 1)` (UI-15), as a function of time for MapLibre.

/** A CSS cubic-bezier through (0,0), (x1,y1), (x2,y2), (1,1): progress for the time `t`, 0 to 1. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (p: number, a: number, b: number): number =>
    3 * a * p * (1 - p) ** 2 + 3 * b * p * p * (1 - p) + p ** 3;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // The curve's own parameter for this time, by bisection.
    let low = 0;
    let high = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (low + high) / 2;
      if (at(mid, x1, x2) < t) low = mid;
      else high = mid;
    }
    return at((low + high) / 2, y1, y2);
  };
}

export const SITE_EASE = bezier(0.2, 0.8, 0.2, 1);
