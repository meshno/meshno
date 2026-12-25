import { describe, expect, it, vi } from 'vitest';
import { SimulatedClock, SimulatedRepeater, type RepeaterOptions } from '../../test/firmware';
import { run, type Entry, type Outcome, type Read, type Run } from './usb';

const BLOCK = [
  'set radio 869.618,62.5,8,8',
  'set name Bergenhus Bryggen',
  'gps advert prefs',
  'region def no vestland',
  'region save',
  'powersaving on',
  'reboot',
];

interface Setup {
  repeater: RepeaterOptions;
  run: Partial<Run>;
}

async function runOn({ repeater: options = {}, run: given = {} }: Partial<Setup> = {}): Promise<{
  outcome: Outcome;
  repeater: SimulatedRepeater;
  logs: Entry[][];
  read: Read[];
  waited: number;
}> {
  const clock = new SimulatedClock();
  const repeater = new SimulatedRepeater(clock, options);
  const logs: Entry[][] = [];
  const read: Read[] = [];
  let waited = 0;
  const outcome = await run({
    port: repeater.port,
    clock,
    wanted: ['no', 'vestland'],
    decide: (found) => {
      read.push(found);
      return Promise.resolve(BLOCK);
    },
    report: (log) => logs.push(log),
    signal: new AbortController().signal,
    seconds: () => 1795000000,
    waiting: () => waited++,
    ...given,
  });
  return { outcome, repeater, logs, read, waited };
}

const commandsOf = (outcome: Outcome): string[] => outcome.log.map(({ command }) => command);

describe('a run', () => {
  it('waits, keeps it awake, reads, sends and restarts it (steps 2 to 7)', async () => {
    const { outcome, repeater, read } = await runOn({ repeater: { powerSaving: true } });
    expect(outcome.end).toBe('sent');
    expect(repeater.ran).toEqual([
      'ver',
      'get role',
      'powersaving',
      'powersaving off',
      'board',
      'get tx',
      'get public.key',
      'gps advert',
      'region',
      'region default',
      'time 1795000000',
      'set radio 869.618,62.5,8,8',
      'set name Bergenhus Bryggen',
      'gps advert prefs',
      'region def no vestland',
      'region save',
      'region',
      'region default',
      'powersaving on',
      'reboot',
    ]);
    expect(read[0]).toMatchObject({
      version: { shown: 'v1.18.0' },
      board: 'Heltec V3',
      tx: 22,
      publicKey: 'ab'.repeat(32),
      gpsAdvert: '> none',
      table: { regions: [] },
    });
    if (outcome.end !== 'sent' || outcome.table === 'unread') return;
    expect(outcome.table?.regions.map(({ name }) => name)).toEqual(['no', 'vestland']);
    expect(repeater.isRestarted).toBe(true);
  });

  it('writes the last two lines together and awaits no reply (USB-26)', async () => {
    const { outcome, repeater } = await runOn();
    expect(repeater.writes.at(-1)).toBe('powersaving on\rreboot\r');
    expect(outcome.log.slice(-2)).toEqual([
      { command: 'powersaving on', state: 'written', reply: null },
      { command: 'reboot', state: 'written', reply: null },
    ]);
  });

  it('sends each command alone, its reply judged, and reports as it goes (USB-10, USB-36)', async () => {
    const { repeater, logs } = await runOn();
    expect(repeater.writes.slice(0, 3)).toEqual(['ver\r', 'get role\r', 'powersaving\r']);
    expect(logs[0]).toEqual([
      { command: 'ver', state: 'answered', reply: 'v1.18.0 (Build: 15 Oct 2026)' },
    ]);
    expect(logs.some((log) => log.at(-1)?.state === 'waiting')).toBe(true);
    expect(logs.at(-1)?.find(({ command }) => command === 'set name Bergenhus Bryggen')).toEqual({
      command: 'set name Bergenhus Bryggen',
      state: 'done',
      reply: 'OK',
    });
  });

  it('leaves power saving alone where it is off (USB-24)', async () => {
    const { repeater } = await runOn();
    expect(repeater.ran).not.toContain('powersaving off');
  });

  it('turns it off, in any case of letters, or where it did not answer (USB-24)', async () => {
    for (const reply of ['ON', null]) {
      const { repeater } = await runOn({ repeater: { replies: { powersaving: reply } } });
      expect(repeater.ran.filter((one) => one === 'powersaving off')).toHaveLength(1);
    }
  });

  it('sets the clock first, from the seconds given (USB-31)', async () => {
    const { repeater } = await runOn();
    expect(repeater.ran.find((one) => one.startsWith('time'))).toBe('time 1795000000');
    expect(repeater.clockSeconds).toBe(1795000000);
  });

  it('takes a clock already set as done', async () => {
    const { outcome } = await runOn({ run: { seconds: () => 0 } });
    expect(outcome.end).toBe('sent');
  });

  it('does not read gps advert again after gps advert prefs (SET-61)', async () => {
    const { repeater } = await runOn();
    expect(repeater.ran.filter((one) => one === 'gps advert')).toHaveLength(1);
  });
});

describe('waiting for it to start (USB-15, USB-16)', () => {
  it('sends ver until it answers, logs only the answer, and says once that it waits', async () => {
    const { outcome, waited, repeater } = await runOn({ repeater: { startMs: 99_000 } });
    expect(outcome.end).toBe('sent');
    expect(waited).toBe(1);
    expect(repeater.writes.filter((one) => one === 'ver\r').length).toBeGreaterThan(40);
    expect(commandsOf(outcome).filter((one) => one === 'ver')).toEqual(['ver']);
  });

  it('does not say it waits when it answers within 6 s', async () => {
    const { waited } = await runOn({ repeater: { startMs: 4000 } });
    expect(waited).toBe(0);
  });

  it('gives up after 150 s, having changed nothing', async () => {
    const { outcome, repeater } = await runOn({ repeater: { startMs: 200_000 } });
    expect(outcome).toMatchObject({ end: 'refused', why: 'silent' });
    expect(repeater.ran).toEqual([]);
  });

  it('takes no reply that is not a version', async () => {
    const { outcome } = await runOn({ repeater: { replies: { ver: 'Unknown command' } } });
    expect(outcome).toMatchObject({ end: 'refused', why: 'silent' });
  });
});

describe('refused before anything is changed', () => {
  it('older than 1.16.0, naming it (USB-17)', async () => {
    const { outcome, repeater } = await runOn({ repeater: { version: 'v1.15.0 (Build: x)' } });
    expect(outcome).toMatchObject({ end: 'refused', why: 'old', found: 'v1.15.0' });
    expect(repeater.ran).toEqual(['ver']);
  });

  it('EasySkyMesh on 1.15, and one not known (USB-19, FW-07)', async () => {
    const old = await runOn({ repeater: { version: 'PowerSaving15.0.1 (Build: x)' } });
    expect(old.outcome).toMatchObject({ end: 'refused', why: 'old', found: 'PowerSaving15.0.1' });
    const unknown = await runOn({ repeater: { version: 'PowerSaving17.2 (Build: x)' } });
    expect(unknown.outcome).toMatchObject({ end: 'refused', why: 'unknown' });
  });

  it('1.19 without GPS is taken, and its position sent as `set advert.loc` (SET-58)', async () => {
    const { outcome, read } = await runOn({
      repeater: { version: 'v1.19.0 (Build: 3 Dec 2026)', hasGps: false },
      run: { decide: () => Promise.resolve(['set advert.loc prefs', 'powersaving on', 'reboot']) },
    });
    expect(read).toEqual([]);
    expect(outcome.log).toContainEqual(
      expect.objectContaining({ command: 'set advert.loc prefs', state: 'done' }),
    );
  });

  it('1.19 refuses an admin password that is the guest one (SET-55)', async () => {
    const { outcome } = await runOn({
      repeater: { version: 'v1.19.0 (Build: 3 Dec 2026)' },
      run: {
        decide: () =>
          Promise.resolve(['set guest.password a', 'password a', 'powersaving on', 'reboot']),
      },
    });
    expect(outcome.end).not.toBe('sent');
    expect(outcome.log.at(-1)).toMatchObject({ command: 'password a', state: 'refused' });
  });

  it('EasySkyMesh on 1.17.1 is taken', async () => {
    const { outcome, read } = await runOn({
      repeater: { version: 'PowerSaving17.1.6 (Build: 7 Oct 2026)' },
    });
    expect(outcome.end).toBe('sent');
    expect(read[0]?.version).toEqual({
      shown: 'PowerSaving17.1.6',
      isEasySkyMesh: true,
      release: [1, 17, 1],
    });
  });

  it('not a repeater, naming what it is, before power saving is touched (USB-20, USB-23)', async () => {
    const { outcome, repeater } = await runOn({
      repeater: { role: 'room_server', powerSaving: true },
    });
    expect(outcome).toMatchObject({ end: 'refused', why: 'role', found: '> room_server' });
    expect(repeater.ran).toEqual(['ver', 'get role']);
  });

  it('no answer to get role stops, sent twice (USB-14, USB-20)', async () => {
    const { outcome, repeater } = await runOn({ repeater: { replies: { 'get role': null } } });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'unanswered', line: 'get role' });
    expect(repeater.ran).toEqual(['ver', 'get role', 'get role']);
    if (outcome.end === 'stopped') expect(outcome.mayBeOff).toBe(false);
  });
});

describe('reading (step 4)', () => {
  it('stops where board or get tx is not answered (USB-27)', async () => {
    for (const command of ['board', 'get tx']) {
      const { outcome } = await runOn({ repeater: { replies: { [command]: null } } });
      expect(outcome).toMatchObject({ end: 'stopped', why: 'unanswered', line: command });
    }
  });

  it('goes on without the public key or gps advert (USB-21)', async () => {
    const { outcome, read } = await runOn({
      repeater: { replies: { 'get public.key': null, 'gps advert': null } },
    });
    expect(outcome.end).toBe('sent');
    expect(read[0]).toMatchObject({ publicKey: null, gpsAdvert: null });
  });

  it('stops where the regions are not read (REG-07)', async () => {
    const { outcome } = await runOn({ repeater: { replies: { 'region default': 'nonsense' } } });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'unanswered', line: 'region default' });
  });

  it('reads the regions it has', async () => {
    const clock = new SimulatedClock();
    const repeater = new SimulatedRepeater(clock);
    repeater.table.command('region put no');
    const read: Read[] = [];
    await run({
      port: repeater.port,
      clock,
      wanted: ['no'],
      decide: (found) => {
        read.push(found);
        return Promise.resolve(null);
      },
      report: () => undefined,
      signal: new AbortController().signal,
      seconds: () => 1,
      waiting: () => undefined,
    });
    expect(read[0]?.table.regions).toEqual([
      { name: 'no', under: null, allows: true, isValid: true },
    ]);
  });
});

describe('a run that stops', () => {
  it('at the questions, turns power saving back on where it was on (USB-25, USB-30)', async () => {
    const { outcome, repeater } = await runOn({
      repeater: { powerSaving: true },
      run: { decide: () => Promise.resolve(null) },
    });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'decided', mayBeOff: false });
    expect(repeater.powerSaving).toBe(true);
    expect(repeater.ran).not.toContain('time 1795000000');
  });

  it('says power saving may be off where turning it on failed, or it was not known (USB-25)', async () => {
    const failed = await runOn({
      repeater: { powerSaving: true, replies: { 'powersaving on': 'Board not supported' } },
      run: { decide: () => Promise.resolve(null) },
    });
    expect(failed.outcome).toMatchObject({ end: 'stopped', mayBeOff: true });
    const unknown = await runOn({
      repeater: { replies: { powersaving: null } },
      run: { decide: () => Promise.resolve(null) },
    });
    expect(unknown.outcome).toMatchObject({ end: 'stopped', mayBeOff: true });
    expect(unknown.repeater.ran).not.toContain('powersaving on');
  });

  it('at a refusal, sends nothing more and does not restart it (USB-33)', async () => {
    const { outcome, repeater } = await runOn({
      repeater: { replies: { 'set name Bergenhus Bryggen': 'Error, bad chars' } },
    });
    expect(outcome).toMatchObject({
      end: 'stopped',
      why: 'refused',
      line: 'set name Bergenhus Bryggen',
    });
    expect(repeater.ran.at(-1)).toBe('set name Bergenhus Bryggen');
    expect(repeater.isRestarted).toBe(false);
  });

  it('goes on after a reply that is noted or unexpected (USB-32)', async () => {
    const { outcome } = await runOn({
      repeater: {
        replies: { 'gps advert prefs': 'Unknown command', 'set radio 869.618,62.5,8,8': 'hm' },
      },
    });
    expect(outcome.end).toBe('sent');
    const others = ['done', 'answered', 'written'];
    expect(outcome.log.filter(({ state }) => !others.includes(state))).toEqual([
      { command: 'set radio 869.618,62.5,8,8', state: 'unexpected', reply: 'hm' },
      { command: 'gps advert prefs', state: 'noted', reply: 'Unknown command' },
    ]);
  });

  it('at a line unanswered twice in step 6, and logs both (USB-14)', async () => {
    const { outcome, repeater } = await runOn({
      repeater: { powerSaving: true, replies: { 'region save': null } },
    });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'unanswered', line: 'region save' });
    expect(outcome.log.filter(({ command }) => command === 'region save')).toEqual([
      { command: 'region save', state: 'unanswered', reply: null },
      { command: 'region save', state: 'unanswered', reply: null },
    ]);
    // After step 6 began, power saving stays off.
    expect(repeater.ran).not.toContain('powersaving on');
    if (outcome.end === 'stopped') expect(outcome.mayBeOff).toBe(true);
  });

  it('takes a region removed by the first of two as done (USB-14)', async () => {
    let calls = 0;
    const clock = new SimulatedClock();
    const repeater = new SimulatedRepeater(clock, { replies: {} });
    const port = {
      write: (bytes: Uint8Array) => {
        const text = new TextDecoder().decode(bytes);
        // The first is run, and its reply is lost.
        if (text === 'region remove old\r' && calls++ === 0) {
          repeater.table.command('region remove old');
          return Promise.resolve();
        }
        return repeater.port.write(bytes);
      },
      listen: repeater.port.listen,
    };
    repeater.table.command('region put old');
    const outcome = await run({
      port,
      clock,
      wanted: [],
      decide: () =>
        Promise.resolve(['region remove old', 'region save', 'powersaving off', 'reboot']),
      report: () => undefined,
      signal: new AbortController().signal,
      seconds: () => 1,
      waiting: () => undefined,
    });
    expect(outcome.end).toBe('sent');
    expect(outcome.log.filter(({ command }) => command === 'region remove old')).toEqual([
      { command: 'region remove old', state: 'unanswered', reply: null },
      { command: 'region remove old', state: 'done', reply: 'Err - not found' },
    ]);
  });

  it('when the user cancels, and still turns power saving back on (USB-25, UI-54)', async () => {
    const controller = new AbortController();
    const { outcome, repeater } = await runOn({
      repeater: { powerSaving: true },
      run: {
        signal: controller.signal,
        decide: () => {
          controller.abort();
          return Promise.resolve(BLOCK);
        },
      },
    });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'cancelled', mayBeOff: false });
    expect(repeater.ran.at(-1)).toBe('powersaving on');
  });

  it('when the connection is lost, with what was sent (USB-35)', async () => {
    const clock = new SimulatedClock();
    const repeater = new SimulatedRepeater(clock, { replies: { 'region save': null } });
    const outcome = await run({
      port: repeater.port,
      clock,
      wanted: [],
      decide: () => Promise.resolve(BLOCK),
      report: (log) => {
        if (log.at(-1)?.command === 'region save') repeater.lose();
      },
      signal: new AbortController().signal,
      seconds: () => 1,
      waiting: () => undefined,
    });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'lost', line: 'region save' });
    expect(commandsOf(outcome)).toContain('region def no vestland');
  });

  it('before step 6, where a line could not be sent (USB-08, USB-09)', async () => {
    for (const block of [['set name a\rreboot', 'powersaving on', 'reboot'], ['set name a']]) {
      const { outcome, repeater } = await runOn({ run: { decide: () => Promise.resolve(block) } });
      expect(outcome).toMatchObject({ end: 'stopped', why: 'line' });
      expect(repeater.ran).not.toContain('time 1795000000');
    }
  });
});

describe('what the review found', () => {
  it('turns power saving back on where powersaving off was not answered (USB-24, USB-25)', async () => {
    const { outcome, repeater } = await runOn({
      repeater: { powerSaving: true, replies: { 'powersaving off': null } },
    });
    expect(outcome).toMatchObject({ end: 'stopped', line: 'powersaving off', mayBeOff: false });
    expect(repeater.ran.at(-1)).toBe('powersaving on');
  });

  it('says power saving may be off where it was not known and off was not answered', async () => {
    const { outcome } = await runOn({
      repeater: { replies: { powersaving: null, 'powersaving off': null } },
    });
    expect(outcome).toMatchObject({ end: 'stopped', mayBeOff: true });
  });

  it('turns power saving back on after a fault of the page, and says so', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { outcome, repeater } = await runOn({
      repeater: { powerSaving: true },
      run: { decide: () => Promise.reject(new Error('bug')) },
    });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'error', mayBeOff: false });
    expect(repeater.powerSaving).toBe(true);
    expect(said).toHaveBeenCalledOnce();
    said.mockRestore();
  });

  it('cancels while it waits to start, having changed nothing (USB-15)', async () => {
    const controller = new AbortController();
    const { outcome, repeater } = await runOn({
      repeater: { startMs: 99_000 },
      run: {
        signal: controller.signal,
        waiting: () => {
          controller.abort();
        },
      },
    });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'cancelled', mayBeOff: false });
    expect(repeater.ran).toEqual([]);
  });

  it('reads a negative power', async () => {
    const { read } = await runOn({ repeater: { replies: { 'get tx': '> -4' } } });
    expect(read[0]?.tx).toBe(-4);
  });

  it('goes on to the restart where the regions are not read again (REG-29)', async () => {
    const clock = new SimulatedClock();
    const repeater = new SimulatedRepeater(clock);
    let isSaved = false;
    const port = {
      write: (bytes: Uint8Array) => {
        const text = new TextDecoder().decode(bytes);
        if (text === 'region save\r') isSaved = true;
        // After saving, `region` is not answered.
        if (isSaved && text === 'region\r') return Promise.resolve();
        return repeater.port.write(bytes);
      },
      listen: repeater.port.listen,
    };
    const outcome = await run({
      port,
      clock,
      wanted: ['no', 'vestland'],
      decide: () => Promise.resolve(BLOCK),
      report: () => undefined,
      signal: new AbortController().signal,
      seconds: () => 1,
      waiting: () => undefined,
    });
    expect(outcome).toMatchObject({ end: 'sent', table: 'unread' });
    expect(repeater.isRestarted).toBe(true);
  });

  it('logs a line cut off by a loss as unanswered, not waiting (USB-35, USB-42)', async () => {
    const clock = new SimulatedClock();
    const repeater = new SimulatedRepeater(clock, { replies: { 'region save': null } });
    const outcome = await run({
      port: repeater.port,
      clock,
      wanted: [],
      decide: () => Promise.resolve(BLOCK),
      report: (log) => {
        if (log.at(-1)?.command === 'region save') repeater.lose();
      },
      signal: new AbortController().signal,
      seconds: () => 1,
      waiting: () => undefined,
    });
    expect(outcome.log.at(-1)).toEqual({
      command: 'region save',
      state: 'unanswered',
      reply: null,
    });
  });
});

describe('what the second review found', () => {
  it('stops as lost where the connection goes before the last write (USB-26, USB-35)', async () => {
    const clock = new SimulatedClock();
    const repeater = new SimulatedRepeater(clock, { powerSaving: true });
    const outcome = await run({
      port: repeater.port,
      clock,
      wanted: [],
      decide: () => Promise.resolve(BLOCK),
      report: (log) => {
        const last = log.at(-1);
        // The last answer of step 6: the table read again after saving.
        const isSaved = log.some(({ command }) => command === 'region save');
        if (isSaved && last?.command === 'region default' && last.state === 'answered') {
          repeater.lose();
        }
      },
      signal: new AbortController().signal,
      seconds: () => 1,
      waiting: () => undefined,
    });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'lost', mayBeOff: true });
    expect(repeater.isRestarted).toBe(false);
  });

  it('stops as lost where the last write never ends', async () => {
    const clock = new SimulatedClock();
    const repeater = new SimulatedRepeater(clock);
    const port = {
      write: (bytes: Uint8Array) =>
        new TextDecoder().decode(bytes).endsWith('reboot\r')
          ? new Promise<void>(() => undefined)
          : repeater.port.write(bytes),
      listen: repeater.port.listen,
    };
    const outcome = await run({
      port,
      clock,
      wanted: [],
      decide: () => Promise.resolve(BLOCK),
      report: () => undefined,
      signal: new AbortController().signal,
      seconds: () => 1,
      waiting: () => undefined,
    });
    expect(outcome).toMatchObject({ end: 'stopped', why: 'lost', line: 'powersaving on' });
  });

  it('stops as lost where the connection goes during the questions (USB-35)', async () => {
    const clock = new SimulatedClock();
    const repeater = new SimulatedRepeater(clock);
    const lost = await run({
      port: repeater.port,
      clock,
      wanted: [],
      decide: () => {
        repeater.lose();
        return new Promise(() => undefined);
      },
      report: () => undefined,
      signal: new AbortController().signal,
      seconds: () => 1,
      waiting: () => undefined,
    });
    expect(lost).toMatchObject({ end: 'stopped', why: 'lost' });
  });

  it('turns power saving off where its answer is neither on nor off (USB-24)', async () => {
    const { repeater } = await runOn({ repeater: { replies: { powersaving: 'Unknown command' } } });
    expect(repeater.ran).toContain('powersaving off');
  });

  it('does not send ver again at once after a reply that is no version (USB-15)', async () => {
    const { repeater } = await runOn({ repeater: { replies: { ver: 'Unknown command' } } });
    expect(repeater.writes.filter((one) => one === 'ver\r').length).toBeLessThanOrEqual(38);
  });
});
