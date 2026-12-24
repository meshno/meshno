import { describe, expect, it } from 'vitest';
import {
  airtimeOf,
  asksFirst,
  delaysOf,
  radioOf,
  readPage,
  silenceOf,
  whyNot,
  type Radio,
} from './timing';

const radio = (bandwidth: number, spreadingFactor: number): Radio => ({
  bandwidth,
  spreadingFactor,
  codingRate: 5,
});

describe('the silence (TIME-35, TIME-36)', () => {
  it.each([
    [62.5, 8, 542, 23],
    [62.5, 7, 287, 12],
    [250, 10, 411, 17],
    [250, 11, 756, 31],
  ])('at %s kHz, SF %i: 40 bytes take %i ms, so %i s', (bandwidth, sf, ms, seconds) => {
    expect(airtimeOf(40, { ...radio(bandwidth, sf), codingRate: 8 })).toBeCloseTo(ms, -1);
    // At 4/8 whatever the repeater's coding rate.
    expect(silenceOf(radio(bandwidth, sf))).toBe(seconds);
  });

  it('is at most 60 s', () => {
    expect(silenceOf(radio(62.5, 12))).toBe(60);
  });

  it('reads the radio from `get radio`', () => {
    expect(radioOf('> 869.6179809,62.500,8,8')).toEqual({
      bandwidth: 62.5,
      spreadingFactor: 8,
      codingRate: 8,
    });
    expect(radioOf('> ??')).toBeNull();
  });
});

describe('a page of neighbours (TIME-50)', () => {
  const entry = (key: number, ago: number, snr: number): number[] => [
    ...Array<number>(8).fill(key),
    ago & 0xff,
    (ago >> 8) & 0xff,
    0,
    0,
    snr & 0xff,
  ];

  it('gives how many it holds, and each with its key, age and SNR', () => {
    const data = Uint8Array.from([12, 0, 2, 0, ...entry(0xab, 300, 26), ...entry(0x01, 7, -8)]);
    expect(readPage(data)).toEqual({
      total: 12,
      neighbours: [
        { key: 'ab'.repeat(8), heardAgo: 300, snr: 6.5 },
        { key: '01'.repeat(8), heardAgo: 7, snr: -2 },
      ],
    });
  });

  it('refuses one cut short, or with more than it holds', () => {
    expect(readPage(Uint8Array.from([1, 0, 1, 0, 0xab]))).toBeNull();
    expect(readPage(Uint8Array.from([0, 0, 1, 0, ...entry(1, 1, 1)]))).toBeNull();
    expect(readPage(Uint8Array.from([0, 0, 0, 0]))).toEqual({ total: 0, neighbours: [] });
  });
});

describe('who counts (TIME-57, TIME-61)', () => {
  const day = 24 * 3600;

  it('heard within 4 days above 0 dB', () => {
    expect(whyNot({ key: '', heardAgo: 4 * day, snr: 0.25 })).toBeNull();
    expect(whyNot({ key: '', heardAgo: 4 * day + 1, snr: 5 })).toBe('old');
    expect(whyNot({ key: '', heardAgo: 60, snr: 0 })).toBe('weak');
    expect(whyNot({ key: '', heardAgo: 5 * day, snr: -3 })).toBe('both');
  });
});

describe('whether to ask first (TIME-20, TIME-21)', () => {
  it('always, up less than a day or not known', () => {
    expect(asksFirst(null, [60, 85])).toEqual({ always: true });
    expect(asksFirst(23 * 3600, [60, 85])).toEqual({ always: true });
  });

  it('else ticked while up no longer than the highest flood advert hours', () => {
    expect(asksFirst(85 * 3600, [60, 85])).toEqual({ always: false, ticked: true });
    expect(asksFirst(85 * 3600 + 1, [60, 85])).toEqual({ always: false, ticked: false });
    expect(asksFirst(30 * 3600, 24)).toEqual({ always: false, ticked: false });
  });
});

describe('delays by hand (TIME-13)', () => {
  it('takes a decimal comma as a point', () => {
    expect(delaysOf(['1,5', ' 0.4 ', '7'])).toEqual([1.5, 0.4, 7]);
  });

  it('refuses one missing, not a number, or beyond SET-15', () => {
    expect(delaysOf(['1', '', '3'])).toBeNull();
    expect(delaysOf(['1', 'x', '3'])).toBeNull();
    expect(delaysOf(['2.1', '0', '3'])).toBeNull();
    expect(delaysOf(['1', '0', '20.5'])).toBeNull();
    expect(delaysOf(['0', '0', '20'])).toEqual([0, 0, 20]);
  });
});
