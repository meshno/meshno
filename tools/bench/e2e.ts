// End to end on the bench: the site's own USB run sets the repeater up for a place in LabLand
// (CTRY-32), then the site's own mesh code logs in over the air and reads back what landed.
// `npm run bench -- e2e`. It changes the repeater's name, regions and settings, all on the bench.
import { Companion } from '../../src/app/companion';
import { logIn, Session } from '../../src/app/mesh';
import { realClock, run, type Entry } from '../../src/app/usb';
import { blockFor, wishOf } from '../../src/domain/commands';
import type { ListedPlace } from '../../src/domain/country';
import { suggestPart, repeaterName } from '../../src/domain/names';
import { locate } from '../../src/domain/regions';
import { readFiles, siteOf } from '../site';
import {
  BENCH,
  BENCH_RADIO,
  findDevices,
  guardedLink,
  guardedPort,
  openBytes,
  SETTLE_MS,
  wait,
} from './bench';

const PLACE = { lat: 56.45, lon: 3.5 };
const PASSWORD = 'password';

const files = readFiles();
const site = siteOf(files);
const location = locate(PLACE, site);
if (location?.country.file.id !== 'xl') throw new Error('The place is not in LabLand.');
const places = (files.countries.xl?.places ?? []) as ListedPlace[];
const part = suggestPart(PLACE, location, places, site.defaults);
const name = repeaterName(part, PLACE, location).name;
const choices = { changed: {}, limits: {}, part, ownerInfo: '', adminPassword: '', custom: [] };
const wish = wishOf(PLACE, site, choices);
const wanted = wish ? [...wish.wanted.map((region) => region.name), ...wish.custom] : [];
console.log(
  `LabLand at ${String(PLACE.lat)}, ${String(PLACE.lon)}: ${name}, regions ${wanted.join(' ')}`,
);

const { repeater, companion: companionPath } = await findDevices();

// --- The USB run, steps 2 to 7, as the page runs it (chapter 06).
const usb = openBytes(repeater);
const port = guardedPort(usb);
await wait(SETTLE_MS);
let shown = 0;
const started = Date.now();
const outcome = await run({
  port,
  clock: realClock,
  wanted,
  decide: (read) => {
    console.log(`read: ${read.board}, ${read.version.shown}, tx ${String(read.tx)}`);
    // As the page's step 5, with the bench's power as the answer to the power question.
    const block = blockFor(PLACE, site, choices, {
      table: read.table,
      removed: new Set(),
      gpsAdvert: read.gpsAdvert,
      power: BENCH.txDbm,
      publicKey: read.publicKey,
    });
    if ('refused' in block) {
      console.log('refused:', block.refused);
      return Promise.resolve(null);
    }
    return Promise.resolve(block.lines);
  },
  report: (log: Entry[]) => {
    for (const { command, state, reply } of log.slice(shown)) {
      if (state !== 'waiting') console.log(`  ${command} -> ${String(reply)} [${state}]`);
    }
    shown = log.filter(({ state }) => state !== 'waiting').length;
  },
  signal: new AbortController().signal,
  seconds: () => Math.floor(Date.now() / 1000),
  waiting: () => {
    console.log('waiting for ver…');
  },
});
await usb.close();
console.log(
  `USB run: ${outcome.end}${'why' in outcome ? ` (${outcome.why})` : ''} in ${String(Math.round((Date.now() - started) / 1000))} s`,
);
if (outcome.end !== 'sent') process.exit(1);

// --- Over the air, once it has restarted and adverted (chapter 07).
console.log('waiting for the repeater to restart and advert…');
await wait(15_000);
const key = outcome.read.publicKey?.toLowerCase() ?? '';
const bytes = openBytes(companionPath);
const companion = new Companion(guardedLink(bytes), realClock, {
  message: () => undefined,
  lost: () => {
    console.log('companion lost');
  },
});
const signal = new AbortController().signal;
const expected: [string, (reply: string) => boolean][] = [
  ['get name', (reply) => reply === `> ${name}`],
  [
    'get radio',
    (reply) =>
      reply.startsWith('> 869.47') &&
      reply.endsWith(`,${String(BENCH.bw)},${String(BENCH.sf)},${String(BENCH.cr)}`),
  ],
  ['get tx', (reply) => reply === `> ${String(BENCH.txDbm)}`],
  ['powersaving', (reply) => reply === 'off'],
  ['region', (reply) => wanted.every((region) => reply.includes(region))],
];
let failed = 0;
try {
  await wait(SETTLE_MS);
  await companion.connect(Math.floor(Date.now() / 1000));
  const contact = (await companion.contacts())?.find((one) => one.key === key);
  if (!contact)
    throw new Error('The companion has not heard the repeater advert since it restarted.');
  console.log(`contact: ${contact.name}`);
  const loggedIn = await logIn(companion, contact, PASSWORD, { isFlood: false, signal });
  if (loggedIn.as !== 'admin') throw new Error(`login: ${loggedIn.as}`);
  const session = new Session(loggedIn.contact, PASSWORD, {
    companion,
    clock: realClock,
    signal,
    report: () => undefined,
  });
  for (const [command, isRight] of expected) {
    const reply = await session.ask(command);
    const ok = reply !== null && isRight(reply);
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${command} -> ${String(reply)}`);
  }
} finally {
  companion.close();
  await bytes.close();
}
console.log(
  failed === 0
    ? `End to end: all landed, on ${BENCH_RADIO}.`
    : `End to end: ${String(failed)} failed.`,
);
process.exitCode = failed === 0 ? 0 : 1;
