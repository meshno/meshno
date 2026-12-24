// A running repeater updated over the air, as the page does it (chapter 07, chapter 08): log in,
// read, tune, the lines of the review for a place in LabLand with `floodMax` changed, send, wait
// for it to restart, and read back; then a status (MESH-150 to MESH-154).
// `npm run bench -- update`. The repeater must be one the companion has heard, password `password`.
import { Companion } from '../../src/app/companion';
import { logIn, readRepeater, restart, sendLines, Session } from '../../src/app/mesh';
import { tune } from '../../src/app/tuning';
import { realClock } from '../../src/app/usb';
import { linesFor } from '../../src/domain/commands';
import { COMMAND_BYTES } from '../../src/domain/companion';
import { resolveSettings, delaysFor } from '../../src/domain/settings';
import { isAtLeast } from '../../src/domain/firmware';
import { locate } from '../../src/domain/regions';
import { review, type Delays } from '../../src/domain/review';
import { radioOf, silenceOf, whyNot } from '../../src/domain/timing';
import { readFiles, siteOf } from '../site';
import { findDevices, guardedLink, openBytes, SETTLE_MS, wait } from './bench';

const PLACE = { lat: 56.45, lon: 3.5 };
const PASSWORD = 'password';
/**
 * `BENCH_RESTART=1` also asks for coding rate 7, so that the review sends `set radio` and `reboot`
 * and step 7 runs; the guard sends the bench's radio, so it restarts on the bench all the same.
 */
const isRestart = process.env.BENCH_RESTART === '1';
const CHANGED = isRestart ? { floodMax: 32, codingRate: 7 } : { floodMax: 32 };
const seconds = (): number => Math.floor(Date.now() / 1000);
const clock = realClock;
const signal = new AbortController().signal;

const site = siteOf(readFiles());
const location = locate(PLACE, site);
if (location?.country.file.id !== 'xl') throw new Error('The place is not in LabLand.');
const settings = resolveSettings(location.country.file, site.defaults, CHANGED);

const { companion: path } = await findDevices();
const bytes = openBytes(path);
const companion = new Companion(guardedLink(bytes), clock, {
  message: () => undefined,
  lost: () => {
    console.log('companion lost');
  },
});
const step = (text: string): void => {
  console.log(`\n== ${text}`);
};

try {
  await wait(SETTLE_MS);
  step('connect and log in');
  await companion.connect(seconds());
  const contacts = (await companion.contacts()) ?? [];
  const contact = contacts.find(({ name }) => name.startsWith('LAB-')) ?? contacts[0];
  if (!contact)
    throw new Error('The companion knows no repeater: run `e2e`, or `console -- advert`.');
  const loggedIn = await logIn(companion, contact, PASSWORD, { isFlood: false, signal });
  if (loggedIn.as !== 'admin') throw new Error(`login: ${loggedIn.as}`);
  console.log(`${contact.name}: admin`);
  const session = new Session(loggedIn.contact, PASSWORD, {
    companion,
    clock,
    signal,
    report: () => undefined,
  });

  step('read (step 4)');
  const wanted = ['xl', 'xl-lab', 'xl-s'];
  const read = await readRepeater(session, wanted, () => Promise.resolve('leave'));
  if (read.end !== 'read') throw new Error(`read: ${read.end}`);
  for (const [command, reply] of read.read.values) console.log(`  ${command} -> ${String(reply)}`);
  console.log(
    `  standing: ${JSON.stringify(read.read.standing)}, up ${String(read.read.upSeconds)} s`,
  );
  console.log(`  health: ${JSON.stringify(read.read.health)}`);

  step('tune (chapter 08)');
  const radio = radioOf(read.read.values.get('get radio') ?? '');
  const started = Date.now();
  const tuned = await tune(session, {
    asks: true,
    silence: radio ? silenceOf(radio) : 60,
    clock,
    signal,
    stopAsking: new AbortController().signal,
    progress: ({ round, silenceLeft, found, done }) => {
      if (silenceLeft === null || silenceLeft % 10 === 0) {
        console.log(
          `  round ${String(round)}, silence ${String(silenceLeft)}, found ${String(found)}, ${String(Math.round(done * 100))} %`,
        );
      }
    },
  });
  console.log(`  ${tuned.end} in ${String(Math.round((Date.now() - started) / 1000))} s`);
  const neighbours = 'neighbours' in tuned ? (tuned.neighbours ?? []) : [];
  const count = neighbours.filter((one) => whyNot(one) === null).length;
  const [, tx, direct, rx] = delaysFor(settings.timing.value, count);
  const found: Delays = [tx, direct, rx];
  console.log(`  ${String(count)} neighbours count: delays ${found.join(', ')}`);

  step('the review’s lines (chapter 07)');
  const release =
    read.read.version.release === 'old' || read.read.version.release === 'unknown'
      ? ([1, 18, 0] as const)
      : read.read.version.release;
  const made = linesFor(
    PLACE,
    site,
    { changed: CHANGED, limits: {}, part: 'Labby', ownerInfo: '', adminPassword: '', custom: [] },
    {
      table: read.read.table,
      removed: new Set(),
      gpsAdvert: read.read.values.get('gps advert') ?? null,
      power: null,
      publicKey: contact.key,
    },
    { bytes: COMMAND_BYTES, hasDef: isAtLeast(release, [1, 17, 0]) },
  );
  const { rows, send } = review({
    lines: made.lines,
    refused: made.refused,
    values: read.read.values,
    isTableRead: read.read.table !== null,
    release,
    name: contact.name,

    changed: CHANGED,
    // As the page marks a row whose setting the user changed (MESH-92).
    edited: new Set(isRestart ? ['hopLimits', 'radio'] : ['hopLimits']),
    ticks: new Map(),
    timing: { mode: 'auto', found },
  });
  for (const row of rows) if (row.differs) console.log(`  ${row.ticked ? '[x]' : '[ ]'} ${row.id}`);
  console.log(`  sends: ${send.join(' | ')}`);

  step('send (step 6) and restart (step 7)');
  const end = await sendLines(session, companion, send, {
    from: 0,
    seconds,
    sent: (_, { line, reply, verdict }) => {
      console.log(`  ${line} -> ${String(reply)} [${verdict}]`);
    },
    reread: (table) => {
      console.log(`  regions read again: ${table ? String(table.regions.length) : 'unanswered'}`);
    },
    wanted,
  });
  console.log(`  ${JSON.stringify(end)}`);
  if (end.end === 'sent' && end.restarts) {
    const back = await restart(session, companion, [PASSWORD], {
      clock,
      signal,
      seconds,
      isAgain: false,
    });
    console.log(`  back: ${JSON.stringify(back)}`);
  }

  step('read back, status');
  const floodMax = await session.ask('get flood.max');
  const ok = floodMax === `> ${String(CHANGED.floodMax)}`;
  console.log(`${ok ? 'ok  ' : 'FAIL'} get flood.max -> ${String(floodMax)}`);
  console.log(`  status -> ${JSON.stringify(await session.status())}`);
  process.exitCode = ok ? 0 : 1;
} finally {
  companion.close();
  await bytes.close();
}
