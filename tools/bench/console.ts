// One or more commands on the repeater's console, guarded: `npm run bench:console -- "get radio" "stats-packets"`.
import { findDevices, guardedPort, openBytes, say, wait, SETTLE_MS } from './bench';

const commands = process.argv.slice(2);
const { repeater } = process.env.BENCH_REPEATER
  ? { repeater: process.env.BENCH_REPEATER }
  : await findDevices();
const bytes = openBytes(repeater);
const port = guardedPort(bytes);
const heard = { text: '' };
port.listen((text) => {
  if (text) heard.text += text;
});
await wait(SETTLE_MS);
for (const command of commands)
  console.log(`${command} -> ${String(await say(port, heard, command, 5000))}`);
await bytes.close();
