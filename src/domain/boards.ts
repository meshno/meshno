// Amplified boards, and the power a repeater on one is set to (chapter 14, USB-27 to USB-29, USB-47).
// All numbers are dBm; power is at the chip (SET-12).

export interface Board {
  suggested: number;
  /** The most that can be chosen (FW-04). */
  highest: number;
  /** Null: none is given, which does not mean that there is none (FW-03). */
  damage: number | null;
  /** Power and the output at the antenna, by power. */
  output: [number, number][];
}

const heltecV4 = {
  suggested: 10,
  highest: 22,
  damage: null,
  output: [
    [10, 22],
    [17, 28],
    [22, 28],
  ],
};
const heltecSmall = {
  suggested: 9,
  highest: 22,
  damage: null,
  output: [
    [9, 22],
    [17, 28],
    [22, 28],
  ],
};
const ikoka30 = { suggested: 19, highest: 19, damage: 19, output: [[19, 30]] };
const ikoka33 = { suggested: 9, highest: 9, damage: 9, output: [[9, 33]] };

/** The whole answer to `board`, and its board (FW-01). */
const BOARDS = new Map<string, Board>(
  (
    [
      [['Heltec V4 OLED', 'Heltec V4 TFT', 'Heltec V4.3 OLED', 'Heltec V4.3 TFT'], heltecV4],
      [
        ['Heltec V4 R8 OLED', 'Heltec V4 R8 TFT'],
        {
          suggested: 10,
          highest: 17,
          damage: null,
          output: [
            [10, 22],
            [17, 28],
          ],
        },
      ],
      [['Heltec T096', 'Heltec Tracker V2'], heltecSmall],
      [['Heltec Tower V2'], { suggested: 12, highest: 22, damage: null, output: [[22, 29]] }],
      [
        [
          'Ikoka Stick-E22-30dBm (Xiao_nrf52)',
          'Ikoka Nano-E22-30dBm (Xiao_nrf52)',
          'Ikoka Handheld E22 30dBm (Xiao_nrf52)',
        ],
        ikoka30,
      ],
      [['Ikoka Stick-E22-33dBm (Xiao_nrf52)', 'Ikoka Nano-E22-33dBm (Xiao_nrf52)'], ikoka33],
      [['LilyGo T-Beam 1W'], { suggested: 22, highest: 22, damage: null, output: [[22, 32]] }],
      [['Meshadventurer'], { suggested: 9, highest: 19, damage: 19, output: [] }],
      [['Meshnology W12'], { suggested: 5, highest: 5, damage: 5, output: [[5, 22]] }],
      [['RAK 3401'], { suggested: 22, highest: 22, damage: null, output: [] }],
      [
        ['Station G2'],
        {
          suggested: 7,
          highest: 19,
          damage: 19,
          output: [
            [7, 27],
            [9, 30],
            [15, 34.5],
            [19, 36.5],
          ],
        },
      ],
      [['Station G3 ESP32'], { suggested: 7, highest: 7, damage: null, output: [] }],
    ] as [string[], Board][]
  ).flatMap(([names, board]) => names.map((name) => [name, board] as const)),
);

/** The amplified board of that name, or null: not in the list (FW-01). */
export const boardOf = (name: string): Board | null => BOARDS.get(name) ?? null;

/**
 * The output at the antenna, an estimate on the high side; below the table a rough one, with the
 * lowest's gain; null is not known (FW-05).
 */
export function outputAt(
  { output }: Board,
  power: number,
): { dBm: number; isRough: boolean } | null {
  const [first] = output;
  if (!first) return null;
  if (power < first[0]) return { dBm: first[1] - first[0] + power, isRough: true };
  for (const [at, [low, out]] of output.entries()) {
    const next = output[at + 1];
    if (power === low) return { dBm: out, isRough: false };
    if (next && power < next[0]) {
      return { dBm: Math.min(out + power - low, next[1]), isRough: false };
    }
  }
  return null;
}

/** Milliwatts, for showing beside dBm (USB-28). */
export const milliwatts = (dBm: number): number => 10 ** (dBm / 10);

/** Above the country's limit, or not known where there is one: warned, allowed (USB-27, USB-29). */
export function isAboveLimit(board: Board, power: number, limit: number | null): boolean {
  if (limit === null) return false;
  const output = outputAt(board, power);
  // A rough one is warned about as if it were the table's lowest.
  const most = output?.isRough ? (board.output[0]?.[1] ?? output.dBm) : output?.dBm;
  return most === undefined || most > limit;
}

/** What step 5 asks about power, from `board`, what `get tx` answered and the setting. */
export type PowerQuestion =
  /** Nothing to ask: `set tx` with this. */
  | { ask: 'none'; power: number }
  /** USB-27, USB-28: a power from 1 to the highest, starting where it says. */
  | { ask: 'amplified'; board: Board; start: number }
  /** USB-47: keep what it has, chosen at first, or take the setting's. */
  | { ask: 'lower'; has: number; setting: number };

export function powerQuestion(
  name: string,
  tx: number,
  setting: number,
  limit: number | null,
): PowerQuestion {
  const board = boardOf(name);
  if (!board)
    return tx < setting ? { ask: 'lower', has: tx, setting } : { ask: 'none', power: setting };
  const isAsked = setting > board.suggested || setting > tx || isAboveLimit(board, setting, limit);
  if (!isAsked) return { ask: 'none', power: setting };
  return {
    ask: 'amplified',
    board,
    start: Math.max(1, Math.min(board.suggested, tx, board.highest)),
  };
}

/** Where the choice starts: the setting's, what the board has (null, USB-47), or the start (USB-28). */
export const firstPower = (question: PowerQuestion): number | null =>
  question.ask === 'none' ? question.power : question.ask === 'lower' ? null : question.start;
