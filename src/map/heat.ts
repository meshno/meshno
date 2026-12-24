/**
 * From cold to warm, by the part of the time the air is busy: the same whatever is shown, so that
 * two setups can be told apart. From the last on it is as warm as it gets (MAP-101).
 */
export const HEAT: readonly (readonly [busy: number, colour: string])[] = [
  [0, '#3b82f6'],
  [0.12, '#22c1c3'],
  [0.25, '#facc15'],
  [0.45, '#f97316'],
  [0.7, '#dc2626'],
];
export const HOTTEST = HEAT.at(-1)?.[0] ?? 1;
