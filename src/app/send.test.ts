import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { SimulatedClock, SimulatedRepeater, type RepeaterOptions } from '../../test/firmware';
import { loader, plan } from './plan.svelte';
import { jobFor, logText, sending, shownCommand, shownReply } from './send.svelte';

const bryggen = { lat: 60.3975, lon: 5.3245 };

beforeEach(async () => {
  vi.stubGlobal('history', { pushState: () => undefined });
  vi.stubGlobal('fetch', (path: string) => {
    const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
    return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(text) as unknown) });
  });
  sending.close();
  plan.startOver();
  await plan.put(bryggen);
  plan.adminPassword = 'secret';
});

function start(options: RepeaterOptions = {}, prepare?: (repeater: SimulatedRepeater) => void) {
  const clock = new SimulatedClock();
  const repeater = new SimulatedRepeater(clock, options);
  prepare?.(repeater);
  const job = jobFor();
  if (!job) throw new Error('no job');
  return { repeater, done: sending.runOn(job, repeater.port, clock) };
}

describe('a run from the page', () => {
  it('asks no question where there is none, and sends the setting’s power (USB-47)', async () => {
    const { repeater, done } = start({ board: 'Heltec V3', tx: 22 });
    expect((await done).end).toBe('sent');
    expect(sending.questions?.power).toEqual({ ask: 'none', power: 22 });
    expect(repeater.settings.get('tx')).toBe('22');
    expect(repeater.ran).toContain('password secret');
  });

  it('asks about power on an amplified board, and sends the one chosen (USB-27, CMD-07)', async () => {
    const { repeater, done } = start({ board: 'Heltec V4 OLED', tx: 22 });
    await vi.waitFor(() => {
      expect(sending.phase).toBe('questions');
    });
    expect(sending.questions?.power).toMatchObject({ ask: 'amplified', start: 10 });
    expect(repeater.ran).not.toContain('time');
    sending.answer({ power: 14, removed: new Set() });
    expect((await done).end).toBe('sent');
    expect(repeater.settings.get('tx')).toBe('14');
  });

  it('keeps the board’s power where the user keeps it: no set tx (USB-47)', async () => {
    const { repeater, done } = start({ board: 'Generic ESP32', tx: 14 });
    await vi.waitFor(() => {
      expect(sending.phase).toBe('questions');
    });
    sending.answer({ power: null, removed: new Set() });
    expect((await done).end).toBe('sent');
    expect(repeater.ran.some((one) => one.startsWith('set tx '))).toBe(false);
  });

  it('offers a region of ours that does not fit, ticked, and removes it (REG-12, USB-49)', async () => {
    const { repeater, done } = start({}, (one) => one.table.command('region put se'));
    await vi.waitFor(() => {
      expect(sending.phase).toBe('questions');
    });
    expect(sending.questions?.removable.map(({ region, ticked }) => [region.name, ticked])).toEqual(
      [['se', true]],
    );
    sending.answer({ power: 22, removed: new Set(['se']) });
    expect((await done).end).toBe('sent');
    expect(repeater.ran).toContain('region remove se');
  });

  it('leaves a region that is not ours, without asking', async () => {
    const { repeater, done } = start({}, (one) => one.table.command('region put mine'));
    expect((await done).end).toBe('sent');
    expect(repeater.ran).not.toContain('region remove mine');
  });

  it('stops at the questions where the user stops, and turns power saving back on (USB-30)', async () => {
    const { repeater, done } = start({ board: 'Heltec V4 OLED', powerSaving: true });
    await vi.waitFor(() => {
      expect(sending.phase).toBe('questions');
    });
    sending.stop();
    expect(await done).toMatchObject({ end: 'stopped', why: 'decided', mayBeOff: false });
    expect(sending.decided).toEqual({ why: 'user' });
    expect(repeater.powerSaving).toBe(true);
  });

  it('stops before step 6 where more than 32 would be there (REG-18, USB-50)', async () => {
    const { repeater, done } = start({}, (one) => {
      // Short names, so that the replies show them all (REG-05).
      for (let at = 0; at < 30; at++) one.table.command(`region put x${String(at)}`);
    });
    expect(await done).toMatchObject({ end: 'stopped', why: 'decided' });
    expect(sending.decided).toMatchObject({ why: 'tooMany' });
    expect(repeater.ran.some((one) => one.startsWith('time'))).toBe(false);
  });

  it('stops where the countries’ data does not come, having sent nothing (REG-16)', async () => {
    vi.spyOn(loader, 'siteOf').mockRejectedValueOnce(new Error('down'));
    const { done } = start({}, (one) => one.table.command('region put se'));
    expect(await done).toMatchObject({ end: 'stopped', why: 'decided' });
    expect(sending.decided).toEqual({ why: 'load' });
  });

  it('sets no password where none is to be set (USB-02)', async () => {
    plan.noPassword = true;
    const { repeater, done } = start({ board: 'Heltec V3' });
    expect((await done).end).toBe('sent');
    expect(repeater.ran.some((one) => one.startsWith('password'))).toBe(false);
  });
});

describe('passwords (USB-39)', () => {
  it('are dots in lines and replies, but a guest password a country publishes', () => {
    expect(shownCommand('password secret', true)).toBe('password ••••••');
    expect(shownCommand('set guest.password guest', true)).toBe('set guest.password guest');
    expect(shownCommand('set guest.password mine', false)).toBe('set guest.password ••••••');
    expect(shownReply('password secret', 'password now: secret')).toBe('password now: ••••••');
    expect(shownReply('set name x', 'OK')).toBe('OK');
  });

  it('are dots where the console asks for one, or sets a private key (MESH-145)', () => {
    expect(shownReply('get guest.password', '> hemmelig')).toBe('> ••••••');
    expect(shownCommand('set prv.key ab12', false)).toBe('set prv.key ••••••');
  });

  it('are dots in the log that is copied (USB-42)', () => {
    const text = logText(
      [
        { command: 'password secret', state: 'done', reply: 'password now: secret' },
        { command: 'region save', state: 'unanswered', reply: null },
      ],
      true,
    );
    expect(text).not.toContain('secret');
    expect(text).toBe('password ••••••\n  done: password now: ••••••\nregion save\n  unanswered');
  });
});

describe('what the review found', () => {
  it('stops while the countries come, and asks nothing (UI-54, USB-25)', async () => {
    let arrive: () => void = () => undefined;
    const came = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const siteOf = loader.siteOf.bind(loader);
    vi.spyOn(loader, 'siteOf').mockImplementationOnce(async (...args) => {
      await came;
      return siteOf(...args);
    });
    const { repeater, done } = start({ powerSaving: true }, (one) =>
      one.table.command('region put se'),
    );
    await vi.waitFor(() => {
      expect(sending.read).not.toBeNull();
    });
    sending.stop();
    arrive();
    expect(await done).toMatchObject({ end: 'stopped', mayBeOff: false });
    expect(sending.phase).not.toBe('questions');
    expect(sending.sentFrom).toBe(-1);
    expect(repeater.powerSaving).toBe(true);
  });

  it('shows nothing more of a run that was closed (USB-38)', async () => {
    const { done } = start({ board: 'Heltec V4 OLED' });
    await vi.waitFor(() => {
      expect(sending.phase).toBe('questions');
    });
    sending.close();
    await done;
    expect(sending.phase).toBe('idle');
    expect(sending.outcome).toBeNull();
    expect(sending.log).toEqual([]);
  });

  it('asks before leaving during a run, and stays where the user says no (USB-38, UI-22)', async () => {
    plan.go('send');
    const { done } = start({ board: 'Heltec V4 OLED', powerSaving: true });
    await vi.waitFor(() => {
      expect(sending.phase).toBe('questions');
    });
    vi.stubGlobal('confirm', () => false);
    plan.go('regions');
    expect(plan.step).toBe('send');
    expect(sending.phase).toBe('questions');
    vi.stubGlobal('confirm', () => true);
    plan.go('regions');
    expect(plan.step).toBe('regions');
    await done;
    expect(sending.phase).toBe('idle');
  });

  it('says that no port was chosen, or that it did not open (USB-04)', async () => {
    const job = jobFor();
    if (!job) throw new Error('no job');
    for (const problem of ['none', 'failed'] as const) {
      await sending.start(job, () => Promise.resolve(problem));
      expect(sending).toMatchObject({ phase: 'idle', portProblem: problem });
    }
  });
});

describe('what the second review found', () => {
  it('closes the port however the run ends (USB-37)', async () => {
    const job = jobFor();
    if (!job) throw new Error('no job');
    for (const options of [{ role: 'room_server' }, { board: 'Heltec V3' }]) {
      const repeater = new SimulatedRepeater(new SimulatedClock(), options);
      const close = vi.fn(() => Promise.resolve());
      await sending.start(job, () => Promise.resolve({ port: repeater.port, close }));
      expect(close).toHaveBeenCalledOnce();
      expect(sending.phase).toBe('end');
    }
  });

  it('leaves the questions as soon as they are answered with a stop (USB-30)', async () => {
    const { done } = start({ board: 'Heltec V4 OLED', powerSaving: true });
    await vi.waitFor(() => {
      expect(sending.phase).toBe('questions');
    });
    sending.answer(null);
    expect(sending.phase).toBe('stopping');
    await done;
  });
});
