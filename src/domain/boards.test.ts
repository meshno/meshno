import { describe, expect, it } from 'vitest';
import {
  boardOf,
  firstPower,
  isAboveLimit,
  milliwatts,
  outputAt,
  powerQuestion,
  type Board,
} from './boards';

const board = (name: string): Board => {
  const found = boardOf(name);
  if (!found) throw new Error(name);
  return found;
};

describe('a board', () => {
  it('is the one whose name is the whole answer, and nothing looser (FW-01)', () => {
    expect(boardOf('Heltec V4 OLED')?.suggested).toBe(10);
    expect(boardOf('Heltec V4.3 TFT')?.highest).toBe(22);
    expect(boardOf('Heltec V4 R8 TFT')?.highest).toBe(17);
    expect(boardOf('heltec v4 oled')).toBeNull();
    expect(boardOf('Heltec V4 OLED ')).toBeNull();
    expect(boardOf('Heltec V4')).toBeNull();
    expect(boardOf('Ikoka Stick-E22-22dBm (Xiao_nrf52)')).toBeNull();
    expect(boardOf('Generic ESP32')).toBeNull();
  });

  it('has its damage limit as its highest, where there is one (FW-03, FW-04)', () => {
    expect(board('Ikoka Stick-E22-33dBm (Xiao_nrf52)')).toMatchObject({ highest: 9, damage: 9 });
    expect(board('Station G2')).toMatchObject({ highest: 19, damage: 19 });
    expect(board('Meshadventurer')).toMatchObject({ suggested: 9, highest: 19, damage: 19 });
  });
});

describe('the output (FW-05)', () => {
  const v4 = board('Heltec V4 OLED');
  const g2 = board('Station G2');

  it('is the table’s where it gives one', () => {
    expect(outputAt(v4, 10)).toEqual({ dBm: 22, isRough: false });
    expect(outputAt(v4, 22)).toEqual({ dBm: 28, isRough: false });
    expect(outputAt(g2, 15)).toEqual({ dBm: 34.5, isRough: false });
  });

  it('between two is the lower plus 1 dB for each dB, not above the higher', () => {
    expect(outputAt(v4, 12)).toEqual({ dBm: 24, isRough: false });
    expect(outputAt(v4, 16)).toEqual({ dBm: 28, isRough: false });
    expect(outputAt(v4, 20)).toEqual({ dBm: 28, isRough: false });
    expect(outputAt(g2, 8)).toEqual({ dBm: 28, isRough: false });
    expect(outputAt(g2, 17)).toEqual({ dBm: 36.5, isRough: false });
  });

  it('below the lowest is rough, with the lowest’s gain', () => {
    expect(outputAt(v4, 5)).toEqual({ dBm: 17, isRough: true });
    expect(outputAt(v4, 1)).toEqual({ dBm: 13, isRough: true });
  });

  it('is not known without any, nor above the last', () => {
    expect(outputAt(board('RAK 3401'), 22)).toBeNull();
    expect(outputAt(board('Heltec V4 R8 OLED'), 18)).toBeNull();
  });

  it('is shown in mW too (USB-28)', () => {
    expect(milliwatts(30)).toBeCloseTo(1000);
    expect(milliwatts(27)).toBeCloseTo(501.2, 1);
  });
});

describe('above the country’s limit (USB-27, USB-29)', () => {
  const v4 = board('Heltec V4 OLED');

  it('is the output above it, or not known', () => {
    expect(isAboveLimit(v4, 15, 27)).toBe(false);
    expect(isAboveLimit(v4, 16, 27)).toBe(true);
    expect(isAboveLimit(board('RAK 3401'), 1, 27)).toBe(true);
  });

  it('warns a rough one as if it were the lowest', () => {
    expect(isAboveLimit(v4, 1, 27)).toBe(false);
    expect(isAboveLimit(board('Heltec Tower V2'), 12, 27)).toBe(true);
  });

  it('is never without a limit', () => {
    expect(isAboveLimit(board('RAK 3401'), 22, null)).toBe(false);
  });
});

describe('the question of power', () => {
  it('on an amplified board, asked where the setting is above its suggestion (USB-27)', () => {
    expect(powerQuestion('Heltec V4 OLED', 10, 22, null)).toMatchObject({
      ask: 'amplified',
      start: 10,
    });
  });

  it('asked where the setting is above what it has, starting there (USB-28)', () => {
    expect(powerQuestion('LilyGo T-Beam 1W', 15, 22, null)).toMatchObject({
      ask: 'amplified',
      start: 15,
    });
  });

  it('asked where the output at the setting is above the limit, or not known (USB-27)', () => {
    expect(powerQuestion('Heltec V4 OLED', 22, 10, 21)).toMatchObject({ ask: 'amplified' });
    expect(powerQuestion('Station G3 ESP32', 7, 7, 27)).toMatchObject({
      ask: 'amplified',
      start: 7,
    });
    expect(powerQuestion('Station G3 ESP32', 7, 7, null)).toEqual({ ask: 'none', power: 7 });
  });

  it('not asked where the setting is within all of that', () => {
    expect(powerQuestion('Heltec V4 OLED', 22, 10, 27)).toEqual({ ask: 'none', power: 10 });
  });

  it('starts at the highest where it has more (FW-04)', () => {
    expect(powerQuestion('Ikoka Stick-E22-33dBm (Xiao_nrf52)', 22, 22, 27)).toMatchObject({
      ask: 'amplified',
      start: 9,
    });
  });

  it('on a board not in the list, asked where it has less than the setting (USB-47)', () => {
    expect(powerQuestion('Generic ESP32', 14, 22, 27)).toEqual({
      ask: 'lower',
      has: 14,
      setting: 22,
    });
    expect(powerQuestion('Heltec V3', 22, 22, 27)).toEqual({ ask: 'none', power: 22 });
    expect(powerQuestion('Heltec V3', 22, 14, 27)).toEqual({ ask: 'none', power: 14 });
  });
});

describe('where the choice starts', () => {
  it('is the setting’s, what the board has, or the start (USB-28, USB-47)', () => {
    expect(firstPower({ ask: 'none', power: 22 })).toBe(22);
    expect(firstPower({ ask: 'lower', has: 14, setting: 22 })).toBeNull();
    expect(firstPower(powerQuestion('Heltec V4 OLED', 22, 22, 27))).toBe(10);
  });
});
