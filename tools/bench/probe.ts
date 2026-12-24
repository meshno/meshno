// Which port is the repeater (a text console) and which the companion (frames): asks each,
// sending nothing that changes a setting. `npm run bench -- probe`
import { openBytes, ports } from './serial';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function probe(
  path: string,
): Promise<{ kind: 'repeater' | 'companion' | 'unknown'; said: string }> {
  const port = openBytes(path);
  const heard: number[] = [];
  port.listen((bytes) => {
    if (bytes) heard.push(...bytes);
  });
  await wait(2500); // A board that restarts when its port opens has booted by now.
  heard.length = 0;
  // A companion's frame: device query, protocol 3 (`MyMesh.cpp`, CMD_DEVICE_QEURY).
  await port.write(Uint8Array.of(0x3c, 2, 0, 22, 3));
  await wait(800);
  const frame = heard.findIndex((byte, i) => byte === 0x3e && heard[i + 3] === 13);
  if (frame >= 0) {
    const said = new TextDecoder().decode(Uint8Array.from(heard.slice(frame + 3 + 8 + 4)));
    await port.close();
    return { kind: 'companion', said: said.replace(/[^\x20-\x7e]+/g, ' ').trim() };
  }
  heard.length = 0;
  await port.write(new TextEncoder().encode('\rver\r'));
  await wait(1200);
  const text = new TextDecoder().decode(Uint8Array.from(heard));
  await port.close();
  if (text.includes('ver')) return { kind: 'repeater', said: text.replace(/\s+/g, ' ').trim() };
  return { kind: 'unknown', said: text.slice(0, 200) };
}

if (import.meta.main) {
  for (const path of ports()) console.log(path, await probe(path));
}
