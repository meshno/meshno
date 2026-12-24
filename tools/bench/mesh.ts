// The site's own mesh code on the bench: the companion connects, finds the repeater, logs in and
// reads a few settings over the air. Only reads. `npm run bench:mesh`
// The admin password is BENCH_PASSWORD, else MeshCore's default, `password`.
import { Companion } from '../../src/app/companion';
import { logIn, Session } from '../../src/app/mesh';
import { realClock } from '../../src/app/usb';
import { findDevices, guardedLink, guardedPort, openBytes, say, wait, SETTLE_MS } from './bench';

const password = process.env.BENCH_PASSWORD ?? 'password';
const { repeater, companion: companionPath } = await findDevices();

// The repeater's key, from its own console, to find it among the companion's contacts.
const usb = openBytes(repeater);
const port = guardedPort(usb);
const heard = { text: '' };
port.listen((text) => {
  if (text) heard.text += text;
});
await wait(SETTLE_MS);
const key = (await say(port, heard, 'get public.key'))?.replace(/^> /, '').toLowerCase() ?? '';
const name = (await say(port, heard, 'get name'))?.replace(/^> /, '') ?? '';
await usb.close();
console.log('repeater', name, key.slice(0, 16));

const bytes = openBytes(companionPath);
const companion = new Companion(guardedLink(bytes), realClock, {
  message: (message) => {
    console.log('message', message);
  },
  lost: () => {
    console.log('companion lost');
  },
  air: (air) => {
    console.log('air', air.kind);
  },
});
const signal = new AbortController().signal;
try {
  console.log('connected', await companion.connect(Math.floor(Date.now() / 1000)));
  console.log('battery', await companion.battery());
  const contacts = (await companion.contacts()) ?? [];
  console.log(
    'contacts',
    contacts.map((c) => `${c.name} ${c.key.slice(0, 8)} ${JSON.stringify(c.path)}`),
  );
  const contact = contacts.find((c) => c.key === key);
  if (!contact)
    throw new Error(
      'The companion has no contact for the repeater: let it advert (`advert` on its console).',
    );
  const started = Date.now();
  const loggedIn = await logIn(companion, contact, password, { isFlood: false, signal });
  console.log('login', loggedIn.as, `${String(Date.now() - started)} ms`);
  if (loggedIn.as === 'admin') {
    const session = new Session(loggedIn.contact, password, {
      companion,
      clock: realClock,
      signal,
      report: () => undefined,
    });
    for (const command of ['ver', 'get radio', 'get tx', 'powersaving', 'get name']) {
      const t = Date.now();
      const reply = await session.askFor(command);
      console.log(
        command,
        '->',
        reply?.text ?? null,
        reply
          ? `${String(reply.snr)} dB, ${String(Date.now() - t)} ms, ${String(reply.sendings)} sendings`
          : '',
      );
    }
  }
} finally {
  companion.close();
  await bytes.close();
}
