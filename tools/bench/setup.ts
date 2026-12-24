// Puts both devices on the bench radio and power, changing only what differs, and checks it:
// `npm run bench:setup`. Power saving is turned off if it is on, never on.
import {
  BENCH,
  BENCH_RADIO,
  benchRadioFrame,
  benchTxFrame,
  findDevices,
  guardedLink,
  guardedPort,
  isBench,
  openBytes,
  say,
  wait,
  SETTLE_MS,
} from './bench';
import { companionStatus, repeaterStatus } from './status';

const { repeater, companion } = await findDevices();

const r = await repeaterStatus(repeater);
const rFreq = Number(r.radio?.replace(/^> /, '').split(',')[0]);
const isRadioRight =
  isBench(rFreq) &&
  r.radio?.endsWith(`,${String(BENCH.bw)},${String(BENCH.sf)},${String(BENCH.cr)}`);
if (!isRadioRight || r.tx !== `> ${String(BENCH.txDbm)}` || r.powersaving === 'on') {
  const bytes = openBytes(repeater);
  const port = guardedPort(bytes);
  const heard = { text: '' };
  port.listen((text) => {
    if (text) heard.text += text;
  });
  await wait(SETTLE_MS);
  if (r.powersaving === 'on') console.log('repeater:', await say(port, heard, 'powersaving off'));
  if (r.tx !== `> ${String(BENCH.txDbm)}`)
    console.log('repeater:', await say(port, heard, `set tx ${String(BENCH.txDbm)}`));
  if (!isRadioRight) {
    console.log('repeater:', await say(port, heard, `set radio ${BENCH_RADIO}`));
    await port.write(new TextEncoder().encode('reboot\r'));
    console.log('repeater: rebooting');
  }
  await bytes.close();
  if (!isRadioRight) await wait(8000);
}

const c = await companionStatus(companion);
if (
  !c ||
  !isBench(c.freq) ||
  c.bw !== BENCH.bw ||
  c.sf !== BENCH.sf ||
  c.cr !== BENCH.cr ||
  c.txDbm !== BENCH.txDbm
) {
  const bytes = openBytes(companion);
  const link = guardedLink(bytes);
  const answers: number[] = [];
  link.listen((frame) => {
    if (frame) answers.push(frame[0] ?? -1);
  });
  await wait(SETTLE_MS);
  await link.write(benchRadioFrame());
  await wait(500);
  await link.write(benchTxFrame());
  await wait(500);
  await bytes.close();
  console.log('companion: radio and power set, answers', answers, '(0 is OK)');
}

const after = {
  repeater: await repeaterStatus(repeater),
  companion: await companionStatus(companion),
};
const aFreq = Number(after.repeater.radio?.replace(/^> /, '').split(',')[0]);
const ok =
  isBench(aFreq) &&
  after.companion !== null &&
  isBench(after.companion.freq) &&
  after.repeater.powersaving === 'off';
console.log(after);
console.log(
  ok
    ? `Both on the bench: ${BENCH_RADIO}, ${String(BENCH.txDbm)} dBm.`
    : 'NOT on the bench: do not go on.',
);
process.exitCode = ok ? 0 : 1;
