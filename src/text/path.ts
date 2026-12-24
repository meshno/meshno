// The path to a repeater, on the map (chapter 10). They load with the map, not
// with the first paint (README, "Budgets").
export const pathTexts = {
  /** On the map: the companion, a repeater where the user put it, a hop not sure (MAP-49 to MAP-53). */
  you: 'You',
  atPlace: (name: string) => `${name} (where you put it)`,
  unsure: (hash: string) => `${hash}?`,
};
