import { describe, expect, it } from 'vitest';
import { readFiles, siteOf } from '../../tools/site';
import { linesFor, NOT_READ, type Choices, type Known } from './commands';
import type { Release } from './firmware';
import { review, isSame, type Reviewed, type RowId } from './review';
import type { Table } from './table';

const site = siteOf(readFiles());
const bryggen = { lat: 60.3975, lon: 5.3245 };
const MESH = { bytes: 157, hasDef: true };
const choices: Choices = {
  changed: {},
  limits: {},
  part: 'Fløyen',
  ownerInfo: '',
  adminPassword: '',
  custom: [],
};
const empty: Table = { allows: true, regions: [], default: null, mayLack: false };
/** As the simulator's repeater answers MESH-61, a new board in Bergen. */
const READ: [string, string | null][] = [
  ['get radio', '> 869.6179809,62.500,8,8'],
  ['get path.hash.mode', '> 0'],
  ['get advert.interval', '> 0'],
  ['get flood.advert.interval', '> 12'],
  ['get flood.max.unscoped', '> 64'],
  ['get owner.info', '> '],
];

function reviewOf({
  choose = {},
  known = {},
  values = [],
  release = [1, 18, 0],
  ...rest
}: {
  choose?: Partial<Choices>;
  known?: Partial<Known>;
  values?: [string, string | null][];
  release?: Release;
} & Partial<Omit<Reviewed, 'lines' | 'refused' | 'values' | 'release'>> = {}) {
  const made = linesFor(
    bryggen,
    site,
    { ...choices, ...choose },
    { ...NOT_READ, table: empty, gpsAdvert: '> prefs', ...known },
    { ...MESH, hasDef: release[1] >= 16 },
  );
  return review({
    lines: made.lines,
    refused: made.refused,
    values: new Map([...READ, ...values]),
    isTableRead: true,
    release,
    name: 'NO-5003 Fløyen',
    changed: choose.changed ?? {},
    edited: new Set(),
    ticks: new Map(),
    timing: { mode: 'auto', found: null },
    ...rest,
  });
}

const row = (result: ReturnType<typeof review>, id: RowId) => {
  const found = result.rows.find((one) => one.id === id);
  if (!found) throw new Error(id);
  return found;
};

describe('the review', () => {
  it('ticks what MeshNO suggests where it differs, and sends only that (MESH-80 to MESH-92)', () => {
    const result = reviewOf();
    const ticked = result.rows.filter(({ ticked }) => ticked).map(({ id }) => id);
    expect(ticked).toEqual([
      'timing',
      'regions',
      'defaultRegion',
      'unscoped',
      'routing',
      'adverts',
      'position',
    ]);
    expect(result.send).toEqual([
      'set path.hash.mode 1',
      'set flood.advert.interval 72',
      'set lat 60.39750',
      'set lon 5.32450',
      'set flood.max.unscoped 6',
      'region def europe eu|europe no no-vest|no no-46 no-4601|no-46 no-4627|no no-bergen|no bgo',
      'region default no',
      'region save',
    ]);
  });

  it('lists timing as a change that tunes first, without lines until tuning found them (TIME-10, TIME-12, TIME-15)', () => {
    const timing = row(reviewOf(), 'timing');
    expect(timing).toMatchObject({ differs: true, ticked: true, tunes: true, lines: [] });
    expect(timing.toRead).toEqual(['get txdelay', 'get direct.txdelay', 'get rxdelay']);
    const unticked = row(reviewOf({ ticks: new Map([['timing', false]]) }), 'timing');
    expect(unticked).toMatchObject({ ticked: false, tunes: false });
  });

  it('sends the delays found in their place, as TIME-04 writes them (TIME-66, MESH-110)', () => {
    const result = reviewOf({ timing: { mode: 'auto', found: [1.3, 0.7, 3] } });
    expect(row(result, 'timing')).toMatchObject({ tunes: false, differs: true });
    expect(result.send.slice(0, 4)).toEqual([
      'set txdelay 1.3',
      'set direct.txdelay 0.7',
      'set rxdelay 3',
      'set path.hash.mode 1',
    ]);
  });

  it('sends none found where all three were read and are those (TIME-64)', () => {
    const read: [string, string][] = [
      ['get txdelay', '> 1.3'],
      ['get direct.txdelay', '> 0.70'],
      ['get rxdelay', '> 3.0'],
    ];
    const result = reviewOf({ timing: { mode: 'auto', found: [1.3, 0.7, 3] }, values: read });
    expect(row(result, 'timing')).toMatchObject({ differs: false, lines: [] });
    expect(result.send.some((line) => line.includes('delay'))).toBe(false);
  });

  it('by hand sends all three, and blocks values that are not valid (TIME-13)', () => {
    const read: [string, string][] = [
      ['get txdelay', '> 1.5'],
      ['get direct.txdelay', '> 0.4'],
      ['get rxdelay', '> 0'],
    ];
    const hand = reviewOf({ timing: { mode: 'hand', delays: [1.5, 0.4, 0] }, values: read });
    expect(row(hand, 'timing').lines).toEqual([
      'set txdelay 1.5',
      'set direct.txdelay 0.4',
      'set rxdelay 0',
    ]);
    const wrong = row(reviewOf({ timing: { mode: 'hand', delays: null } }), 'timing');
    expect(wrong).toMatchObject({ blocked: 'timing', lines: [] });
  });

  it('compares numbers as numbers, to the setting’s precision (MESH-64)', () => {
    expect(isSame('set radio 869.618,62.5,8,8', '> 869.6179809,62.500,8,8', 'set radio ')).toBe(
      true,
    );
    expect(isSame('set radio 869.618,62.5,8,5', '> 869.6179809,62.500,8,8', 'set radio ')).toBe(
      false,
    );
    expect(isSame('set dutycycle 10', '> 10.0%', 'set dutycycle ')).toBe(true);
    expect(isSame('set loop.detect minimal', '> moderate', 'set loop.detect ')).toBe(false);
  });

  it('does not send what was not read, unless the user set it (MESH-63)', () => {
    const unread = reviewOf({
      values: [['get radio', null]],
      choose: { changed: { codingRate: 5 } },
    });
    expect(row(unread, 'radio').blocked).toBe('unread');
    const loop = reviewOf({ choose: { changed: { loopDetect: 'strict' } } });
    expect(row(loop, 'routing').items.find(({ line }) => line.startsWith('set loop'))?.sends).toBe(
      true,
    );
    const own = reviewOf();
    expect(row(own, 'routing').lines).toEqual(['set path.hash.mode 1']);
  });

  it('changes only the coding rate, restarts, and sends it last (MESH-86, MESH-93, MESH-110)', () => {
    const result = reviewOf({ choose: { changed: { codingRate: 5 } } });
    expect(row(result, 'radio')).toMatchObject({ ticked: true, restarts: true, blocked: null });
    expect(result.send.slice(-2)).toEqual(['set radio 869.618,62.5,8,5', 'reboot']);
    expect(result.rows.filter(({ restarts }) => restarts).map(({ id }) => id)).toEqual(['radio']);
  });

  it('blocks the radio on another channel, with USB the way out (MESH-94)', () => {
    const result = reviewOf({ values: [['get radio', '> 869.525,250.000,11,5']] });
    expect(row(result, 'radio')).toMatchObject({ blocked: 'channel', lines: [] });
  });

  it('does not touch `flood.max.unscoped` on 1.15 (MESH-03)', () => {
    const result = reviewOf({ release: [1, 15, 0] });
    expect(row(result, 'unscoped').blocked).toBe('version');
    expect(result.send.some((line) => line.startsWith('set flood.max.unscoped'))).toBe(false);
  });

  it('holds the default region while the regions differ and are not ticked (MESH-95)', () => {
    const result = reviewOf({ ticks: new Map([['regions', false]]) });
    expect(row(result, 'defaultRegion').blocked).toBe('regionsFirst');
    expect(result.send.filter((line) => line.startsWith('region'))).toEqual([]);
  });

  it('sends power only against what `get tx` answered, and last but the radio (MESH-104, MESH-110)', () => {
    const unread = reviewOf({ choose: { changed: { txPower: 14 } }, known: { power: 14 } });
    expect(row(unread, 'power').blocked).toBe('unread');
    const read = reviewOf({
      choose: { changed: { txPower: 14 } },
      known: { power: 14 },
      values: [['get tx', '> 22']],
      edited: new Set(['power']),
    });
    expect(row(read, 'power')).toMatchObject({ ticked: true, lines: ['set tx 14'] });
    expect(read.send.at(-1)).toBe('set tx 14');
  });

  it('sends a gain only to a repeater that answered it, and the front end’s from 1.17 (MESH-03, MESH-97)', () => {
    const changed = { femRxGain: 'on' as const };
    expect(row(reviewOf({ choose: { changed } }), 'receiver').lines).toEqual([]);
    const answered = reviewOf({ choose: { changed }, values: [['get radio.fem.rxgain', '> off']] });
    expect(row(answered, 'receiver').items.find(({ line }) => line.includes('fem'))?.sends).toBe(
      true,
    );
    const old = reviewOf({
      choose: { changed },
      values: [['get radio.fem.rxgain', '> off']],
      release: [1, 16, 0],
    });
    expect(row(old, 'receiver').items.every(({ sends }) => !sends)).toBe(true);
  });

  it('has the position as a row like power: not read, then compared, never 0, 0 (MESH-87)', () => {
    const unread = row(reviewOf(), 'position');
    expect(unread).toMatchObject({ differs: true, ticked: true });
    expect(unread.toRead).toEqual(['get lat', 'get lon']);
    expect(unread.lines.some((line) => line.startsWith('set lat 60.3975'))).toBe(true);
    expect(unread.lines.some((line) => /^set l(at|on) 0\.0+$/.test(line))).toBe(false);
    const same = reviewOf({
      values: [
        ['get lat', '> 60.3975'],
        ['get lon', '> 5.3245'],
      ],
    });
    expect(row(same, 'position')).toMatchObject({ differs: false, ticked: false });
    const moved = reviewOf({
      values: [
        ['get lat', '> 60.5'],
        ['get lon', '> 5.3245'],
      ],
    });
    expect(row(moved, 'position')).toMatchObject({ differs: true, ticked: true });
  });

  it('shares the position with `set advert.loc` from 1.19 (SET-58)', () => {
    const { lines } = row(
      reviewOf({ release: [1, 19, 0], known: { gpsAdvert: null, hasAdvertLoc: true } }),
      'position',
    );
    expect(lines).toEqual(['set lat 60.39750', 'set lon 5.32450', 'set advert.loc prefs']);
  });

  it('never ticks the name, and blocks it alone when it is wrong (MESH-88, MESH-98)', () => {
    const renamed = reviewOf({ choose: { part: 'Ulriken' } });
    expect(row(renamed, 'name')).toMatchObject({ differs: true, ticked: false });
    const wrong = reviewOf({ choose: { part: 'A name far too long for it' } });
    expect(row(wrong, 'name').blocked).toBe('name');
    expect(row(wrong, 'routing').ticked).toBe(true);
  });

  it('leaves out the guest password, `set repeat` and the delays (MESH-04, MESH-85, MESH-102)', () => {
    const lines = reviewOf().rows.flatMap(({ items }) => items.map(({ line }) => line));
    expect(
      lines.some((line) =>
        /^set (repeat|guest\.password|txdelay|direct\.txdelay|rxdelay) /.test(line),
      ),
    ).toBe(false);
  });

  it('saves the regions after a new default alone (REG-25, REG-26)', () => {
    const names = [
      'eu',
      'europe',
      'no',
      'no-vest',
      'no-46',
      'no-4601',
      'no-4627',
      'no-bergen',
      'bgo',
    ];
    const table: Table = {
      allows: true,
      regions: names.map((name) => ({ name, under: null, allows: true, isValid: true })),
      default: null,
      mayLack: false,
    };
    const result = reviewOf({ known: { table } });
    expect(row(result, 'regions').differs).toBe(false);
    expect(result.send.filter((line) => line.startsWith('region'))).toEqual([
      'region default no',
      'region save',
    ]);
  });

  it('offers what each row can read when asked (MESH-62)', () => {
    expect(row(reviewOf(), 'power').toRead).toEqual(['get tx', 'board']);
    expect(row(reviewOf(), 'routing').toRead).toEqual(['get loop.detect', 'get multi.acks']);
    expect(row(reviewOf({ release: [1, 16, 0] }), 'receiver').toRead).toEqual([
      'get agc.reset.interval',
      'get radio.rxgain',
    ]);
    expect(row(reviewOf(), 'adverts').toRead).toEqual([]);
  });
});
