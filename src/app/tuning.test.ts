import { describe, expect, it } from 'vitest';
import { SimulatedCompanion, type CompanionOptions } from '../../test/companion';
import { SimulatedClock } from '../../test/firmware';
import { Tags } from '../domain/companion';
import { Companion } from './companion';
import { Session, type Entry } from './mesh';
import { tune, type Progress, type Tuned } from './tuning';

const never = new AbortController().signal;
const neighbour = (i: number) => ({
  key: (i + 16).toString(16).repeat(8),
  heardAgo: 60 * i,
  snr: 5,
});
const held = Array.from({ length: 12 }, (_, i) => neighbour(i));

/** `during` sees each step, with the simulated companion, to change what it hears meanwhile. */
async function tuning(
  options: CompanionOptions,
  tuned: Partial<Tuned> = {},
  during: (progress: Progress, simulated: SimulatedCompanion) => void = () => undefined,
) {
  const clock = new SimulatedClock();
  const simulated = new SimulatedCompanion(clock, options);
  const companion = new Companion(
    simulated.link,
    clock,
    { message: () => undefined, lost: () => undefined },
    new Tags(() => 0),
  );
  const [contact] = (await companion.contacts()) ?? [];
  if (!contact) throw new Error('no contact');
  let log: Entry[] = [];
  const signal = tuned.signal ?? never;
  const session = new Session(contact, 'password', {
    companion,
    clock,
    signal,
    report: (entries) => (log = entries),
  });
  const progress: Progress[] = [];
  const started = clock.now();
  const end = await tune(session, {
    asks: true,
    silence: 23,
    clock,
    signal,
    stopAsking: never,
    ...tuned,
    progress: (one) => {
      progress.push(one);
      tuned.progress?.(one);
      during(one, simulated);
    },
  });
  const readings = log.filter(({ command }) => command === 'neighbours');
  return { end, simulated, progress, readings, ms: clock.now() - started, log };
}

const discovers = (simulated: SimulatedCompanion) =>
  simulated.sent.filter((line) => line.endsWith('discover.neighbors')).length;

describe('tuning without asking (TIME-31)', () => {
  it('reads the table once, page after page, in one line of the history (TIME-50, TIME-56)', async () => {
    const { end, simulated, readings } = await tuning({ neighbours: held }, { asks: false });
    expect(end).toEqual({ end: 'found', neighbours: held });
    expect(discovers(simulated)).toBe(0);
    expect(readings).toHaveLength(1);
    expect(readings[0]?.reading).toEqual({ page: 2, sendings: 2, held: 12, failed: false });
  });

  it('a page lost after another came is read again from there (TIME-53)', async () => {
    const { end, readings } = await tuning(
      { neighbours: held, drops: (command, sending) => command === 'neighbours 10' && sending < 4 },
      { asks: false },
    );
    expect(end.end === 'found' && end.neighbours).toHaveLength(12);
    expect(readings[0]?.reading).toEqual({ page: 2, sendings: 6, held: 12, failed: false });
  });

  it('no page answered: the path is recovered, then tuning has failed (TIME-52)', async () => {
    const { end, readings, log } = await tuning(
      { neighbours: held, drops: (command) => command === 'neighbours 0' },
      { asks: false },
    );
    expect(end).toEqual({ end: 'failed', why: 'reading', neighbours: null });
    expect(readings[0]?.reading?.failed).toBe(true);
    expect(log.some(({ command }) => command === 'neighbours')).toBe(true);
  });

  it('a page without the entries its total leaves is a failed reading, read again (TIME-54)', async () => {
    const { end, readings } = await tuning(
      { neighbours: held, onPage: (_, sending) => (sending === 0 ? 'empty' : undefined) },
      { asks: false },
    );
    expect(end.end === 'found' && end.neighbours).toHaveLength(12);
    expect(readings[0]?.reading?.failed).toBe(false);
  });

  it('a table that moved between pages is read again, without a neighbour twice (TIME-54)', async () => {
    // Someone new is heard while the second page is asked for: every entry moves down by one.
    let companion: SimulatedCompanion | null = null;
    let isHeard = false;
    const { end, simulated } = await tuning(
      {
        neighbours: held,
        onPage: (offset) => {
          if (offset !== 10 || isHeard) return undefined;
          isHeard = true;
          companion?.hear(neighbour(50));
          return undefined;
        },
      },
      { asks: false },
      (_, one) => {
        companion = one;
      },
    );
    const keys = end.end === 'found' ? end.neighbours.map(({ key }) => key) : [];
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(13);
    expect(simulated.written.filter((code) => code === 50)).toHaveLength(4);
  });

  it('an empty first reading is believed after four (TIME-55)', async () => {
    const { end, simulated } = await tuning({}, { asks: false });
    expect(end).toEqual({ end: 'found', neighbours: [] });
    expect(simulated.written.filter((code) => code === 50)).toHaveLength(4);
  });
});

describe('tuning with asking (TIME-32 to TIME-41)', () => {
  it('two rounds when the second finds nobody new, each with its silence', async () => {
    const { end, simulated, ms, readings } = await tuning({
      neighbours: held.slice(0, 2),
      discovers: [neighbour(20)],
    });
    expect(discovers(simulated)).toBe(2);
    expect(end.end === 'found' && end.neighbours.map(({ key }) => key)).toContain(
      neighbour(20).key,
    );
    expect(ms).toBeGreaterThanOrEqual(2 * 23_000);
    // The second reading saw the same total, and read no more (TIME-54).
    expect(readings.map(({ reading }) => reading?.held)).toEqual([3, 3]);
  });

  it('a third round when the second found someone new, at most four (TIME-37)', async () => {
    const heard = new Set<number>();
    // Someone new is heard in the silence of every round.
    const { end, simulated } = await tuning(
      { neighbours: held.slice(0, 1) },
      {},
      ({ round, silenceLeft }, companion) => {
        if (silenceLeft === 23 && !heard.has(round)) {
          heard.add(round);
          companion.hear(neighbour(30 + round));
        }
      },
    );
    expect(discovers(simulated)).toBe(4);
    expect(end.end === 'found' && end.neighbours).toHaveLength(5);
  });

  it('a third round only for someone new by key, not for the first reading (TIME-37)', async () => {
    const { simulated } = await tuning(
      { neighbours: held.slice(0, 1) },
      {},
      ({ round, silenceLeft }, companion) => {
        if (round === 1 && silenceLeft === 23) companion.hear(neighbour(40));
      },
    );
    expect(discovers(simulated)).toBe(2);
  });

  it('sends nothing to the repeater in the silence (TIME-34)', async () => {
    const written: number[] = [];
    await tuning({ neighbours: held.slice(0, 2) }, {}, ({ silenceLeft }, simulated) => {
      if (silenceLeft === 23 || silenceLeft === 1) written.push(simulated.written.length);
    });
    expect(written).toHaveLength(4);
    expect(written[0]).toBe(written[1]);
    expect(written[2]).toBe(written[3]);
  });

  it('`discover.neighbors` unanswered in a later round ends the rounds, with what was read (TIME-41)', async () => {
    let discovers = 0;
    const { end, simulated } = await tuning({
      neighbours: held.slice(0, 2),
      refuses: (command) => command.endsWith('discover.neighbors') && ++discovers > 1,
    });
    expect(end.end === 'found' && end.neighbours).toHaveLength(2);
    expect(simulated.sent.filter((line) => line.endsWith('discover.neighbors'))).toHaveLength(1);
  });

  it('progress never goes back, and ends whole', async () => {
    const { progress } = await tuning({ neighbours: held.slice(0, 2) });
    const done = progress.map(({ done }) => done);
    expect(done.every((one, i) => i === 0 || one >= (done[i - 1] ?? 0))).toBe(true);
    expect(progress.some(({ silenceLeft }) => silenceLeft === 23)).toBe(true);
    expect(progress.at(-1)?.found).toBe(2);
  });

  it('`discover.neighbors` unanswered twice: read once, and tuning has failed (TIME-33, TIME-41)', async () => {
    const { end, simulated } = await tuning({
      neighbours: held.slice(0, 2),
      refuses: (command) => command.endsWith('discover.neighbors'),
    });
    expect(end).toEqual({ end: 'failed', why: 'discover', neighbours: held.slice(0, 2) });
    expect(simulated.written.filter((code) => code === 2)).toHaveLength(2);
  });

  it('stopping asking gives up the round and reads once (TIME-38)', async () => {
    const stopAsking = new AbortController();
    const { end, simulated, ms } = await tuning(
      { neighbours: held.slice(0, 2) },
      {
        stopAsking: stopAsking.signal,
        progress: ({ silenceLeft }) => {
          if (silenceLeft === 20) stopAsking.abort();
        },
      },
    );
    expect(end.end === 'found' && end.neighbours.map(({ key }) => key)).toEqual(
      held.slice(0, 2).map(({ key }) => key),
    );
    expect(discovers(simulated)).toBe(1);
    expect(ms).toBeLessThan(23_000);
  });

  it('Stop ends it at once, reading nothing more (TIME-39)', async () => {
    const stop = new AbortController();
    const { end, simulated } = await tuning(
      { neighbours: held.slice(0, 2) },
      {
        signal: stop.signal,
        progress: ({ silenceLeft }) => {
          if (silenceLeft === 20) stop.abort();
        },
      },
    );
    expect(end).toEqual({ end: 'stopped' });
    expect(simulated.written.filter((code) => code === 50)).toHaveLength(0);
  });
});
