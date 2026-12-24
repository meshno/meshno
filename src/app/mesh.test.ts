// Chapter 07, steps 1 to 4, on a companion and repeater simulated from the source: unproven.
import { describe, expect, it } from 'vitest';
import { KEY, SimulatedCompanion, type CompanionOptions } from '../../test/companion';
import { SimulatedClock } from '../../test/firmware';
import { passedOnBy, Tags, type Contact } from '../domain/companion';
import { readPage } from '../domain/timing';
import { Companion, Lost, Stopped, waitFor, type Air, type Message } from './companion';
import {
  advertise,
  logIn,
  readRepeater,
  restart,
  sendLines,
  Session,
  type Answer,
  type Entry,
  type Sent,
} from './mesh';

function setUp(options: CompanionOptions = {}) {
  const clock = new SimulatedClock();
  const simulated = new SimulatedCompanion(clock, options);
  const messages: Message[] = [];
  let losses = 0;
  const companion = new Companion(
    simulated.link,
    clock,
    {
      message: (message) => messages.push(message),
      lost: () => losses++,
    },
    new Tags(() => 0),
  );
  return { clock, simulated, companion, messages, losses: () => losses };
}

const never = new AbortController().signal;

async function contactOf(companion: Companion) {
  const [contact] = (await companion.contacts()) ?? [];
  if (!contact) throw new Error('no contact');
  return contact;
}

async function sessionOf(options: CompanionOptions = {}) {
  const set = setUp(options);
  const contact = await contactOf(set.companion);
  let log: Entry[] = [];
  const session = new Session(contact, 'password', {
    companion: set.companion,
    clock: set.clock,
    signal: never,
    report: (entries) => (log = entries),
  });
  return { ...set, session, log: () => log };
}

describe('the companion', () => {
  it('gives its version and name, and its clock is set (MESH-05, MESH-12)', async () => {
    const { companion, simulated } = setUp({ version: 'v1.14.1', name: 'Pocket T1000' });
    expect(await companion.connect(1_800_000_000)).toEqual({
      name: 'Pocket T1000',
      at: null,
      key: '00'.repeat(32),
      version: 'v1.14.1',
    });
    expect(simulated.clockSeconds).toBe(1_800_000_000);
  });

  it('is connected when its clock is ahead already (MESH-12)', async () => {
    const { companion, simulated } = setUp({ clockSeconds: 1_900_000_000 });
    expect(await companion.connect(1_800_000_000)).toMatchObject({ version: 'v1.18.0' });
    expect(simulated.clockSeconds).toBe(1_900_000_000);
  });

  it('gives its battery in millivolts (MESH-16)', async () => {
    const { companion } = setUp({ millivolts: 3700 });
    expect(await companion.battery()).toBe(3700);
  });

  it('lists its contacts, with the path to each (MESH-20, MESH-22)', async () => {
    const { companion } = setUp({ path: [0x1234, 0xabcd], hashBytes: 2 });
    expect(await companion.contacts()).toEqual([
      {
        key: KEY,
        type: 2,
        name: 'NO-5003 Fløyen',
        path: ['1234', 'abcd'],
        at: { lat: 60.3975, lon: 5.3245 },
        heard: 1_800_000_000,
      },
    ]);
  });

  it('asks one thing at a time (MESH-40)', async () => {
    const { companion, simulated } = setUp();
    await Promise.all([companion.battery(), companion.contacts(), companion.battery()]);
    expect(simulated.written).toEqual([20, 4, 20]);
  });

  it('shows messages that arrive meanwhile, and keeps them (MESH-15)', async () => {
    const { companion, simulated, messages } = setUp();
    simulated.receive('Hei fra Bergen');
    await companion.battery();
    expect(messages).toEqual([{ from: 'cafe0000beef', text: 'Hei fra Bergen' }]);
  });

  it('shows channel messages, and a reply behind one is not held up (MESH-15)', async () => {
    const { companion, simulated, messages, clock } = setUp();
    const contact = await contactOf(companion);
    simulated.receiveOnChannel(1, 'Kari: Hei');
    const reply = await companion.command(contact.key, 'get radio', never);
    expect(reply?.text).toBe('> 869.6179809,62.500,8,8');
    expect(clock.now()).toBeLessThan(1000);
    expect(messages).toEqual([{ channel: 1, text: 'Kari: Hei' }]);
  });

  it('empties its queue on connecting, so that nothing waiting is lost (MESH-15)', async () => {
    const { companion, simulated, messages } = setUp();
    simulated.receiveEarlier('Fra i går');
    await companion.connect(1_800_000_000);
    await companion.battery();
    expect(messages).toEqual([{ from: 'cafe0000beef', text: 'Fra i går' }]);
  });

  it('let go by the page, says nothing of a loss, and nothing more goes (MESH-13)', async () => {
    const { companion, losses } = setUp();
    companion.close();
    await expect(companion.battery()).rejects.toBeInstanceOf(Lost);
    expect(losses()).toBe(0);
  });

  it('says once that it is lost, and what runs or comes next ends (MESH-13)', async () => {
    const { companion, simulated, losses } = setUp();
    simulated.lose();
    await expect(companion.battery()).rejects.toBeInstanceOf(Lost);
    await expect(companion.contacts()).rejects.toBeInstanceOf(Lost);
    expect(losses()).toBe(1);
  });

  it('waits twice its estimate and 3 s, at least 8 s, or 3 s for a login (MESH-50)', () => {
    expect(waitFor(1000)).toBe(8000);
    expect(waitFor(4000)).toBe(11_000);
    expect(waitFor(0, true)).toBe(3000);
    expect(waitFor(37_000)).toBe(77_000);
  });
});

describe('a command', () => {
  it('goes with a tag, and its reply comes without it, with how well it was heard (MESH-41)', async () => {
    const { companion, simulated } = setUp();
    expect(await companion.command(KEY, 'get radio', never)).toEqual({
      text: '> 869.6179809,62.500,8,8',
      snr: -10,
      sendings: 1,
      isFlood: false,
    });
    expect(simulated.sent).toEqual(['00|get radio']);
  });

  it('is sent up to four times, 0.5, 1 and 2 s apart, each with its own tag (MESH-51)', async () => {
    const { companion, simulated, clock } = setUp();
    const drops = (_: string, sending: number) => sending < 3;
    const { companion: dropping, simulated: lossy, clock: lossyClock } = setUp({ drops });
    expect(await dropping.command(KEY, 'get lat', never)).toMatchObject({ text: '> 0.0' });
    expect(lossy.sent).toEqual(['00|get lat', '01|get lat', '02|get lat', '03|get lat']);
    expect(lossyClock.ms).toBe(3 * 8000 + 500 + 1000 + 2000);

    const always = setUp({ drops: () => true });
    expect(await always.companion.command(KEY, 'get lat', never)).toBeNull();
    expect(always.simulated.sent).toHaveLength(4);
    expect(await companion.command(KEY, 'get lon', never)).not.toBeNull();
    expect([simulated.sent, clock.ms]).toEqual([['00|get lon'], 0]);
  });

  it('is sent once where MESH-52 says, and as typed from the console (MESH-140)', async () => {
    const { companion, simulated } = setUp({ drops: () => true });
    expect(await companion.command(KEY, 'advert', never, { isOnce: true })).toBeNull();
    expect(await companion.command(KEY, 'get lat', never, { isTyped: true })).toBeNull();
    expect(simulated.sent).toEqual(['00|advert', 'get lat']);
  });

  it('`region` goes without a tag (MESH-42)', async () => {
    const { companion, simulated } = setUp();
    expect((await companion.command(KEY, 'region', never))?.text).toMatch(/^\*/);
    expect(simulated.sent).toEqual(['region']);
  });

  it('stops at once, and nothing more goes out (MESH-56)', async () => {
    const { companion, simulated } = setUp({ drops: () => true });
    const stop = new AbortController();
    const asked = companion.command(KEY, 'get lat', stop.signal);
    stop.abort();
    await expect(asked).rejects.toBeInstanceOf(Stopped);
    expect(simulated.sent.length).toBeLessThanOrEqual(1);
  });
});

describe('the login', () => {
  it('as admin with a blank password where the companion is known (MESH-30)', async () => {
    const { companion } = setUp({ knowsCompanion: true });
    const contact = await contactOf(companion);
    expect(await logIn(companion, contact, '', { isFlood: false, signal: never })).toEqual({
      as: 'admin',
      contact,
    });
  });

  it('as guest goes no further (MESH-32)', async () => {
    const { companion } = setUp();
    const contact = await contactOf(companion);
    expect(await logIn(companion, contact, 'guest', { isFlood: false, signal: never })).toEqual({
      as: 'guest',
    });
  });

  it('unanswered along a known path, forgets it and floods once more (MESH-33, MESH-37)', async () => {
    const { companion, simulated } = setUp({ path: [0x50] });
    const contact = await contactOf(companion);
    simulated.written.length = 0;
    expect(await logIn(companion, contact, 'wrong', { isFlood: false, signal: never })).toEqual({
      as: 'none',
    });
    expect(simulated.written).toEqual([26, 13, 26]);
  });

  it('floods at once when asked (MESH-34)', async () => {
    const { companion, simulated } = setUp({ path: [0x50] });
    const contact = await contactOf(companion);
    simulated.written.length = 0;
    await logIn(companion, contact, 'password', { isFlood: true, signal: never });
    expect(simulated.written.slice(0, 2)).toEqual([13, 26]);
  });

  it('answered to a flood, reads the contacts again for the path found (MESH-36)', async () => {
    const { companion } = setUp({
      path: [0x50],
      isOutOfReachDirect: true,
      foundPath: [0x61, 0x72],
    });
    const contact = await contactOf(companion);
    const login = await logIn(companion, contact, 'password', { isFlood: false, signal: never });
    expect(login.as === 'admin' && login.contact.path).toEqual(['61', '72']);
  });

  it('out of reach, or with a wrong password, is not answered (MESH-37)', async () => {
    const { companion } = setUp({ path: null, isOutOfReach: true });
    const contact = await contactOf(companion);
    expect(await logIn(companion, contact, 'password', { isFlood: false, signal: never })).toEqual({
      as: 'none',
    });
  });
});

describe('asking a logged-in repeater', () => {
  it('logs each command with its reply, time and signal (MESH-69, MESH-141)', async () => {
    const { session, log } = await sessionOf();
    expect(await session.ask('get owner.info')).toBe('> ');
    expect(log()).toEqual([
      { command: 'get owner.info', state: 'answered', reply: '> ', snr: -10, at: 0, took: 0 },
    ]);
  });

  it('unanswered along a known path, forgets it, floods a login and asks again (MESH-54)', async () => {
    const drops = (command: string, sending: number) => command === 'get lat' && sending < 4;
    const { session, simulated } = await sessionOf({ path: [0x50], drops, foundPath: [0x61] });
    expect(await session.ask('get lat')).toBe('> 0.0');
    expect(simulated.written.filter((code) => code === 26)).toHaveLength(1);
    expect(session.contact.path).toEqual(['61']);
  });

  it('does so at most three times until a read or asking again (MESH-55)', async () => {
    const { session, simulated } = await sessionOf({ path: [0x50], drops: () => true });
    for (let i = 0; i < 4; i++) expect(await session.ask('get lat')).toBeNull();
    const logins = () => simulated.written.filter((code) => code === 26).length;
    expect(logins()).toBe(3);
    session.resetRecoveries();
    await session.ask('get lat');
    expect(logins()).toBe(6);
  });

  it('without a known path, does not (MESH-54)', async () => {
    const { session, simulated } = await sessionOf({ path: null, drops: () => true });
    expect(await session.ask('get lat')).toBeNull();
    expect(simulated.written.filter((code) => code === 26)).toHaveLength(0);
  });
});

describe('the read', () => {
  const leave = (): Promise<Answer> => Promise.resolve('leave');
  /** What the repeater was sent, without tags. */
  const ran = (simulated: SimulatedCompanion) =>
    simulated.sent.map((text) => (text[2] === '|' ? text.slice(3) : text));

  it('asks MESH-61’s values in its order, and where it stands (MESH-61, MESH-71)', async () => {
    const { session, simulated } = await sessionOf({ upSeconds: 7200 });
    simulated.repeater.settings.set('lat', '60.39751');
    simulated.repeater.settings.set('lon', '5.32449');
    const end = await readRepeater(session, ['no-bergen'], leave);
    expect(ran(simulated).filter((command) => !command.startsWith('region'))).toEqual([
      'ver',
      'get radio',
      'get path.hash.mode',
      'get advert.interval',
      'get flood.advert.interval',
      'get flood.max.unscoped',
    ]);
    if (end.end !== 'read') throw new Error(end.end);
    expect(end.read.values.get('get radio')).toBe('> 869.6179809,62.500,8,8');
    expect(end.read.table).toMatchObject({ allows: true, regions: [] });
    expect(end.read.standing.from).toBe('advert');
    expect(end.read.upSeconds).toBe(7200);
  });

  it('on 1.15, does not read `flood.max.unscoped` (MESH-03)', async () => {
    const { session, simulated } = await sessionOf({ repeater: { version: 'v1.15.0 (Build: x)' } });
    expect((await readRepeater(session, [], leave)).end).toBe('read');
    expect(ran(simulated)).not.toContain('get flood.max.unscoped');
  });

  it('does not read the position, `get lat`, `get lon` or `gps advert` (MESH-61)', async () => {
    const { session, simulated } = await sessionOf({ at: null });
    const end = await readRepeater(session, [], leave);
    for (const command of ['get lat', 'get lon', 'gps advert']) {
      expect(ran(simulated)).not.toContain(command);
    }
    if (end.end !== 'read') throw new Error(end.end);
    expect(end.read.standing).toEqual({ place: null, from: 'none' });
  });

  it('refuses one older than 1.15.0, or not known, naming it (MESH-01)', async () => {
    for (const [version, found] of [
      ['v1.14.1 (Build: x)', 'v1.14.1'],
      ['PowerSaving14.2', 'PowerSaving14.2'],
      ['PowerSaving16.5', 'PowerSaving16.5'],
      ['Unknown command', 'Unknown command'],
    ] as const) {
      const { session, simulated } = await sessionOf({ repeater: { version } });
      expect(await readRepeater(session, [], leave)).toEqual({ end: 'refused', found });
      expect(ran(simulated)).toEqual(['ver']);
    }
    const easy = await sessionOf({ repeater: { version: 'PowerSaving15.0.1' } });
    expect((await readRepeater(easy.session, [], leave)).end).toBe('read');
  });

  it('asks the user about one unanswered: again, or leave it unknown (MESH-63, MESH-66)', async () => {
    const drops = (command: string, sending: number) =>
      (command === 'get path.hash.mode' && sending < 4) || command === 'get advert.interval';
    const { session } = await sessionOf({ path: null, drops });
    const asked: string[] = [];
    const end = await readRepeater(session, [], (command) => {
      asked.push(command);
      return Promise.resolve(command === 'get path.hash.mode' ? 'again' : 'leave');
    });
    expect(asked).toEqual(['get path.hash.mode', 'get advert.interval']);
    if (end.end !== 'read') throw new Error(end.end);
    expect(end.read.values.get('get path.hash.mode')).toBe('> 0');
    expect(end.read.values.get('get advert.interval')).toBeNull();
  });

  it('ends when asking again is unanswered too (MESH-67)', async () => {
    const drops = (command: string) => command === 'get radio';
    const { session } = await sessionOf({ path: null, drops });
    const again = (): Promise<Answer> => Promise.resolve('again');
    expect(await readRepeater(session, [], again)).toEqual({ end: 'silent', command: 'get radio' });
  });

  it('ends after two commands in a row unanswered (MESH-67)', async () => {
    const drops = (command: string) => command === 'get radio' || command === 'get path.hash.mode';
    const { session } = await sessionOf({ path: null, drops });
    expect(await readRepeater(session, [], leave)).toEqual({
      end: 'silent',
      command: 'get path.hash.mode',
    });
  });

  it('gives up on `ver` when the user does (MESH-66)', async () => {
    const { session } = await sessionOf({ path: null, drops: (command) => command === 'ver' });
    expect(await readRepeater(session, [], leave)).toEqual({ end: 'silent', command: 'ver' });
  });

  it('with the regions unanswered, goes on without them (REG-07)', async () => {
    let regions = 0;
    const drops = (command: string) => command === 'region' && ++regions > 0;
    const { session } = await sessionOf({ path: null, drops });
    const end = await readRepeater(session, [], () => Promise.resolve('leave'));
    expect(end.end === 'read' && end.read.table).toBeNull();
  });

  it('ends when the companion is lost (MESH-13)', async () => {
    const { session, simulated } = await sessionOf();
    simulated.lose();
    expect(await readRepeater(session, [], leave)).toEqual({ end: 'lost' });
  });
});

describe('sending (MESH-110 to MESH-116)', () => {
  async function run(
    lines: string[],
    options: CompanionOptions = {},
    { from = 0, stopAt }: { from?: number; stopAt?: string } = {},
  ) {
    const stop = new AbortController();
    const set = setUp(options);
    const contact = await contactOf(set.companion);
    const session = new Session(contact, 'password', {
      companion: set.companion,
      clock: set.clock,
      signal: stop.signal,
      report: () => undefined,
    });
    const sent: Sent[] = [];
    const reread: unknown[] = [];
    const end = await sendLines(session, set.companion, lines, {
      from,
      seconds: () => 1_800_000_000,
      sent: (_, one) => {
        sent.push(one);
        if (one.line === stopAt) stop.abort();
      },
      reread: (table) => reread.push(table),
      wanted: [],
    });
    return { ...set, end, sent, reread, session };
  }

  it('sets the clocks first, judges each reply, and does not wait for `reboot`', async () => {
    const { end, sent, simulated } = await run([
      'set path.hash.mode 1',
      'powersaving on',
      'reboot',
    ]);
    expect(end).toEqual({ end: 'sent', restarts: true });
    expect(sent.map(({ line, verdict }) => [line, verdict])).toEqual([
      ['clock sync', 'done'],
      ['set path.hash.mode 1', 'done'],
      ['powersaving on', 'done'],
      ['reboot', 'done'],
    ]);
    expect(simulated.clockSeconds).toBe(1_800_000_000);
    expect(simulated.sent.at(-1)).toBe('reboot');
  });

  it('stops at a refusal, with the line (MESH-111, MESH-113)', async () => {
    const { end, sent } = await run(['set path.hash.mode 1', 'set advert.interval 0'], {
      repeater: { replies: { 'set path.hash.mode 1': 'Error, must be 0,1, or 2' } },
    });
    expect(end).toEqual({ end: 'refused', at: 1 });
    expect(sent.at(-1)?.verdict).toBe('refused');
  });

  it('stops at a silence, but not at a silent `clock sync` (MESH-112)', async () => {
    const drops = (command: string) =>
      command === 'clock sync' || command === 'set advert.interval 0';
    const { end, sent } = await run(['set path.hash.mode 1', 'set advert.interval 0'], {
      drops,
      path: null,
    });
    expect(sent[0]).toMatchObject({ line: 'clock sync', verdict: 'unanswered' });
    expect(end).toEqual({ end: 'silent', at: 2 });
  });

  it('goes on from the first line not answered (MESH-113)', async () => {
    const { simulated, end } = await run(
      ['set path.hash.mode 1', 'set advert.interval 0'],
      {},
      { from: 2 },
    );
    expect(end).toEqual({ end: 'sent', restarts: false });
    expect(simulated.sent.map((line) => line.slice(3))).toEqual(['set advert.interval 0']);
  });

  it('stops at once, saying where (MESH-56, MESH-114)', async () => {
    const { end, simulated } = await run(
      ['set path.hash.mode 1', 'set advert.interval 0'],
      {},
      {
        stopAt: 'set path.hash.mode 1',
      },
    );
    expect(end).toEqual({ end: 'stopped', at: 2 });
    expect(simulated.sent.some((line) => line.endsWith('set advert.interval 0'))).toBe(false);
  });

  it('reads the regions again after `region save`, and nothing else after a set (MESH-115, REG-29)', async () => {
    const { reread, simulated } = await run([
      'set flood.max.unscoped 6',
      'region put no',
      'region save',
    ]);
    expect(reread).toHaveLength(1);
    expect(reread[0]).toMatchObject({ regions: [{ name: 'no' }] });
    expect(simulated.sent.some((line) => line.endsWith('get flood.max.unscoped'))).toBe(false);
  });

  it('counts `Err - not found` to a second sending of `region remove` as done (MESH-57)', async () => {
    const options: CompanionOptions = {
      drops: (command, sending) => command === 'region remove no' && sending === 0,
    };
    const set = setUp(options);
    set.simulated.repeater.reply('region put no');
    const contact = await contactOf(set.companion);
    const session = new Session(contact, 'password', {
      companion: set.companion,
      clock: set.clock,
      signal: never,
      report: () => undefined,
    });
    const sent: Sent[] = [];
    await sendLines(session, set.companion, ['region remove no'], {
      from: 1,
      seconds: () => 1_800_000_000,
      sent: (_, one) => sent.push(one),
      reread: () => undefined,
      wanted: [],
    });
    expect(sent).toEqual([{ line: 'region remove no', reply: 'Err - not found', verdict: 'done' }]);
  });
});

describe('the restart (MESH-120 to MESH-124)', () => {
  async function restarted(options: CompanionOptions, passwords: string[], isAgain = false) {
    const { session, companion, clock, simulated } = await sessionOf(options);
    await session.tell('reboot');
    const back = await restart(session, companion, passwords, {
      clock,
      signal: never,
      seconds: () => 1_800_000_000,
      isAgain,
    });
    return { back, clock, simulated };
  }

  it('logs in after 20 s, blank, then the new password, then the old, 10 s apart', async () => {
    const { back, clock, simulated } = await restarted({ adminPassword: 'nytt' }, [
      'nytt',
      'password',
    ]);
    expect(back).toMatchObject({
      back: true,
      password: 'nytt',
      clock: { verdict: 'done' },
      radio: '> 869.6179809,62.500,8,8',
    });
    // Away for 25 s: the blank one at 20 s goes unanswered, the new one at 30 s is let in.
    expect(clock.now()).toBeGreaterThanOrEqual(30_000);
    expect(simulated.clockSeconds).toBe(1_800_000_000);
  });

  it('says when it is not back after six logins, and does not send `reboot` again (MESH-122)', async () => {
    const { back, simulated } = await restarted({ restartMs: 600_000 }, ['password']);
    expect(back).toEqual({ back: false });
    expect(simulated.sent.filter((line) => line === 'reboot')).toHaveLength(1);
  });
});

describe('the advert (MESH-132)', () => {
  it('is sent once, and the contacts show the new name and position', async () => {
    const { session, companion, clock } = await sessionOf();
    await session.ask('set name NO-5003 Ulriken');
    await session.ask('set lat 60.37750');
    const at = { lat: 60.3775, lon: 5.3245 };
    expect(await advertise(session, companion, { clock, name: 'NO-5003 Ulriken', at })).toBe(true);
    expect(await advertise(session, companion, { clock, name: 'NO-5003 Fløyen', at })).toBe(false);
    expect(clock.now()).toBeGreaterThanOrEqual(20_000);
  });
});

describe('what the review found', () => {
  it('stops at `reboot` when the companion does not send it, and does not take it as sent (MESH-111)', async () => {
    const set = setUp({ refuses: (text) => text === 'reboot' });
    const contact = await contactOf(set.companion);
    const session = new Session(contact, 'password', {
      companion: set.companion,
      clock: set.clock,
      signal: never,
      report: () => undefined,
    });
    const sent: Sent[] = [];
    const end = await sendLines(session, set.companion, ['set radio 869.618,62.5,8,5', 'reboot'], {
      from: 0,
      seconds: () => 1_800_000_000,
      sent: (_, one) => sent.push(one),
      reread: () => undefined,
      wanted: [],
    });
    expect(end).toEqual({ end: 'silent', at: 2 });
    expect(sent.at(-1)).toEqual({ line: 'reboot', reply: null, verdict: 'unanswered' });
    expect(session.log.at(-1)?.state).toBe('unanswered');
  });

  it('stops the restart at once, logging in no more (MESH-56)', async () => {
    const { session, companion, clock, simulated } = await sessionOf();
    const stop = new AbortController();
    stop.abort();
    await expect(
      restart(session, companion, ['password'], {
        clock,
        signal: stop.signal,
        seconds: () => 1_800_000_000,
        isAgain: false,
      }),
    ).rejects.toBeInstanceOf(Stopped);
    expect(simulated.written.filter((code) => code === 26)).toHaveLength(0);
  });
});

describe('the simulator over the air (`?simulate`)', () => {
  it('answers after the airtime there and back, and asks again what the air lost', async () => {
    const lost = [true];
    const { clock, companion } = setUp({
      path: [0x3c],
      air: { loss: 0.5, random: () => (lost.shift() ? 0 : 1) },
    });
    const contact = await contactOf(companion);
    const started = clock.now();
    expect(
      await logIn(companion, contact, 'password', { isFlood: false, signal: never }),
    ).toMatchObject({ as: 'admin' });
    // The first sending went unanswered, then a wait, then the flood there and back.
    expect(clock.now() - started).toBeGreaterThan(waitFor(500 + (6 * 400 + 250) * 2, true));
  });
});

describe('the neighbours (TIME-50, TIME-51)', () => {
  const held = Array.from({ length: 12 }, (_, i) => ({
    key: (i + 16).toString(16).repeat(8),
    heardAgo: 100 * (i + 1),
    snr: i - 2,
  }));

  it('come ten at a time, newest first, with how many it holds', async () => {
    const { companion } = setUp({ neighbours: held });
    const first = await companion.neighbours(KEY, 0, never);
    const page = first && readPage(first.data);
    expect(page?.total).toBe(12);
    expect(page?.neighbours.map(({ key }) => key)).toEqual(held.slice(0, 10).map(({ key }) => key));
    const second = await companion.neighbours(KEY, 10, never);
    expect(second && readPage(second.data)?.neighbours).toEqual(
      held.slice(10).map((one) => ({ ...one, heardAgo: one.heardAgo })),
    );
  });

  it('a page lost is asked for again, and says after how many sendings it came', async () => {
    const { companion, clock } = setUp({
      neighbours: held,
      drops: (command, sending) => command === 'neighbours 0' && sending === 0,
    });
    const started = clock.now();
    const page = await companion.neighbours(KEY, 0, never);
    expect(page?.sendings).toBe(2);
    // One and a half times a command's wait for the first.
    expect(clock.now() - started).toBeGreaterThanOrEqual(1.5 * waitFor(1000));
  });

  it('`discover.neighbors` adds those that answer it', async () => {
    const found = { key: 'ee'.repeat(8), heardAgo: 0, snr: 7.5 };
    const { session, simulated } = await sessionOf({
      neighbours: held.slice(0, 1),
      discovers: [found],
    });
    expect(await session.ask('discover.neighbors')).toBe('OK - Discover sent');
    expect(simulated.neighbours.map(({ key }) => key)).toEqual([found.key, held[0]?.key]);
  });
});

describe('what happens on the air (MESH-150, MESH-151)', () => {
  function heard(options: CompanionOptions) {
    const clock = new SimulatedClock();
    const simulated = new SimulatedCompanion(clock, options);
    const air: Air[] = [];
    const companion = new Companion(
      simulated.link,
      clock,
      { message: () => undefined, lost: () => undefined, air: (one) => air.push(one) },
      new Tags(() => 0),
    );
    return { companion, air };
  }

  it('each sending direct or flood, and an answer by flood with its hops, then the path changed', async () => {
    const { companion, air } = heard({ path: null, foundPath: [0x61, 0x72] });
    const contact = await contactOf(companion);
    await companion.command(contact.key, 'ver', never);
    // Answered at once by the simulator, the push may come before the companion's `sent` is taken.
    expect(air).toContainEqual({ kind: 'out', isFlood: true, expected: 1000 });
    expect(air).toContainEqual({ kind: 'back', hops: 2 });
    expect(air).toContainEqual({ kind: 'pathChanged', key: KEY });
    air.length = 0;
    await companion.command(contact.key, 'ver', never);
    expect(air).toEqual([
      { kind: 'out', isFlood: false, expected: 1000 },
      { kind: 'back', hops: null },
    ]);
  });

  it('a sending unanswered says so, before the next goes', async () => {
    const { companion, air } = heard({ drops: (_, sending) => sending === 0 });
    const contact = await contactOf(companion);
    await companion.command(contact.key, 'ver', never);
    expect(air.map(({ kind }) => kind)).toEqual(['out', 'unanswered', 'out', 'back']);
  });

  it('gives the companion’s own position (MAP-49)', async () => {
    const { companion } = heard({ companionAt: { lat: 60.39, lon: 5.32 } });
    expect((await companion.connect(1_800_000_000))?.at).toEqual({ lat: 60.39, lon: 5.32 });
  });
});

describe('our flood heard passed on (MESH-155)', () => {
  it('by each repeater on the path it found, and nothing of a stranger’s', async () => {
    const clock = new SimulatedClock();
    const simulated = new SimulatedCompanion(clock, { path: null, foundPath: [0x3c, 0x61] });
    const heard: Uint8Array[] = [];
    const companion = new Companion(
      simulated.link,
      clock,
      { message: () => undefined, lost: () => undefined, heard: (raw) => heard.push(raw) },
      new Tags(() => 0),
    );
    const contact = await contactOf(companion);
    await companion.command(contact.key, 'ver', never);
    const by = heard.map((raw) => passedOnBy(raw, KEY, '00'.repeat(32)));
    expect(by).toEqual(['3c', '61', null]);
  });
});

describe('the path told as it changes (MAP-52, MAP-90)', () => {
  it('a path forgotten in a recovery is told, so the old is not drawn', async () => {
    const clock = new SimulatedClock();
    const simulated = new SimulatedCompanion(clock, {
      path: [0x50],
      drops: (command) => command === 'ver',
      isOutOfReachDirect: false,
    });
    const companion = new Companion(
      simulated.link,
      clock,
      { message: () => undefined, lost: () => undefined },
      new Tags(() => 0),
    );
    const contact = await contactOf(companion);
    const moved: Contact['path'][] = [];
    const session = new Session(contact, 'wrong', {
      companion,
      clock,
      signal: never,
      report: () => undefined,
      moved: (one) => moved.push(one.path),
    });
    await session.ask('ver');
    expect(moved).toEqual(['unknown']);
  });

  it('Stop ends what is under way', async () => {
    const clock = new SimulatedClock();
    const simulated = new SimulatedCompanion(clock, {});
    const air: Air[] = [];
    const companion = new Companion(
      simulated.link,
      clock,
      { message: () => undefined, lost: () => undefined, air: (one) => air.push(one) },
      new Tags(() => 0),
    );
    const contact = await contactOf(companion);
    const stop = new AbortController();
    stop.abort();
    await expect(companion.command(contact.key, 'ver', stop.signal)).rejects.toThrow(Stopped);
    expect(air.at(-1)).toEqual({ kind: 'ended' });
  });
});
