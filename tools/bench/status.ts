// What each device runs on, read only: `npm run bench:status`.
import {
  BENCH_RADIO,
  findDevices,
  guardedLink,
  guardedPort,
  isBench,
  openBytes,
  say,
  wait,
  SETTLE_MS,
} from './bench';

export async function repeaterStatus(path: string): Promise<{
  radio: string | null;
  tx: string | null;
  powersaving: string | null;
  name: string | null;
}> {
  const bytes = openBytes(path);
  const port = guardedPort(bytes);
  const heard = { text: '' };
  port.listen((text) => {
    if (text) heard.text += text;
  });
  await wait(SETTLE_MS);
  const radio = await say(port, heard, 'get radio');
  const tx = await say(port, heard, 'get tx');
  const powersaving = await say(port, heard, 'powersaving');
  const name = await say(port, heard, 'get name');
  await bytes.close();
  return { radio, tx, powersaving, name };
}

/** The companion's own: power and radio from its self info (`MyMesh.cpp:1084-1116`). */
export async function companionStatus(path: string): Promise<{
  name: string;
  txDbm: number;
  freq: number;
  bw: number;
  sf: number;
  cr: number;
  key: string;
} | null> {
  const bytes = openBytes(path);
  const link = guardedLink(bytes);
  const got: { self: Uint8Array | null } = { self: null };
  link.listen((frame) => {
    if (frame?.[0] === 5) got.self = frame;
  });
  await wait(SETTLE_MS);
  await link.write(Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0, ...new TextEncoder().encode('bench')]));
  for (let i = 0; i < 100 && !got.self; i++) await wait(20);
  await bytes.close();
  const frame = got.self;
  if (!frame) return null;
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  const key = Array.from(frame.subarray(4, 36), (b) => b.toString(16).padStart(2, '0')).join('');
  return {
    name: new TextDecoder().decode(frame.subarray(58)),
    txDbm: view.getInt8(2),
    freq: view.getUint32(48, true) / 1000,
    bw: view.getUint32(52, true) / 1000,
    sf: frame[56] ?? 0,
    cr: frame[57] ?? 0,
    key,
  };
}

if (import.meta.main) {
  const { repeater, companion } = await findDevices();
  const r = await repeaterStatus(repeater);
  const c = await companionStatus(companion);
  const rFreq = Number(r.radio?.replace(/^> /, '').split(',')[0]);
  console.log(
    'repeater ',
    repeater,
    r,
    isBench(rFreq) ? 'ON BENCH' : `NOT on bench (${BENCH_RADIO})`,
  );
  console.log(
    'companion',
    companion,
    c,
    c && isBench(c.freq) ? 'ON BENCH' : `NOT on bench (${BENCH_RADIO})`,
  );
}
