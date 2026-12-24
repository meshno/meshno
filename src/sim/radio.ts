// What a simulated radio makes of a signal. What the land takes of it is worked out by
// `tools/terrain.ts` when the nodes are made.

/** Semtech's lowest SNR for spreading factors 7 to 12 (`RadioLibWrappers.cpp:224-231`). */
const LOWEST_SNR = [-7.5, -10, -12.5, -15, -17.5, -20];
export const lowestSnr = (spreadingFactor: number): number => {
  const snr = LOWEST_SNR[spreadingFactor - 7];
  if (snr === undefined)
    throw new RangeError(`No SNR for spreading factor ${String(spreadingFactor)}`);
  return snr;
};

/** How good a reception was, 0 to 1 (`RadioLibWrappers.cpp:233-242`). */
export function scoreOf(snr: number, spreadingFactor: number, bytes: number): number {
  const over = (snr - lowestSnr(spreadingFactor)) / 10;
  return Math.max(0, Math.min(1, over * (1 - bytes / 256)));
}

/** A link this much too weak to be read still disturbs others, dB. */
export const DISTURBS = 10;
/** Of each antenna, dBi. */
const ANTENNA = 2;
/** What the receiver itself adds to the noise, dB. */
const NOISE_FIGURE = 6;

/** Sent with `power` dBm and heard on `bandwidth` kHz after `loss` dB. */
export const snrOf = (power: number, loss: number, bandwidth: number): number =>
  power + 2 * ANTENNA - loss - (-174 + 10 * Math.log10(bandwidth * 1000) + NOISE_FIGURE);
