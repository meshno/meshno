// The page itself on the bench, in Chromium, as a user would click it.
// Playwright cannot choose a port in Chrome's chooser, so the page's `navigator.serial` is a
// stand-in that hands the bytes to the bench's ports in Node, through the guard. All else is the
// page's own: its screens, `serial.ts`, the USB run and the companion over USB.
// `npm run bench -- browser [new|existing]`, with neither: both.
import { spawn } from 'node:child_process';
import { chromium, type Page } from '@playwright/test';
import { findDevices, guardCommand, guardFrame, openBytes, wait } from './bench';
import type { Bytes } from './serial';

type Role = 'repeater' | 'companion';
const PORT = 5199;
const URL_BASE = `http://localhost:${String(PORT)}`;
const LABBY = 'link=1&task=repeater&at=56.45000,3.50000';
const which = process.argv[2] ?? 'both';

/** What the page writes, guarded: the repeater's lines, the companion's frames. */
function guarded(role: Role, bytes: Uint8Array): Uint8Array {
  if (role === 'repeater') {
    const text = new TextDecoder().decode(bytes);
    const safe = text
      .split('\r')
      .map((line) => (line === '' ? line : guardCommand(line)))
      .join('\r');
    return new TextEncoder().encode(safe);
  }
  const out: number[] = [];
  let at = 0;
  while (at + 3 <= bytes.length && bytes[at] === 0x3c) {
    const length = (bytes[at + 1] ?? 0) | ((bytes[at + 2] ?? 0) << 8);
    const frame = guardFrame(bytes.subarray(at + 3, at + 3 + length));
    out.push(0x3c, frame.length & 0xff, frame.length >> 8, ...frame);
    at += 3 + length;
  }
  if (at !== bytes.length) throw new Error('bench: a companion write that is not whole frames');
  return Uint8Array.from(out);
}

async function bridge(page: Page, paths: Record<Role, string>): Promise<void> {
  const open = new Map<Role, Bytes>();
  await page.exposeFunction('benchOpen', (role: Role) => {
    const bytes = openBytes(paths[role]);
    open.set(role, bytes);
    bytes.listen((piece) => {
      const data = piece ? Array.from(piece) : null;
      void page
        .evaluate(
          ([r, d]) => {
            (window as unknown as { benchPush: (r: string, d: number[] | null) => void }).benchPush(
              r,
              d,
            );
          },
          [role, data] as const,
        )
        .catch(() => undefined);
    });
  });
  await page.exposeFunction('benchWrite', async (role: Role, data: number[]) => {
    await open.get(role)?.write(guarded(role, Uint8Array.from(data)));
  });
  await page.exposeFunction('benchClose', async (role: Role) => {
    await open.get(role)?.close();
    open.delete(role);
  });
  await page.addInitScript(() => {
    type Bench = {
      benchOpen: (role: string) => Promise<void>;
      benchWrite: (role: string, data: number[]) => Promise<void>;
      benchClose: (role: string) => Promise<void>;
      benchPush: (role: string, data: number[] | null) => void;
      benchNext: string;
    };
    const w = window as unknown as Bench;
    const pushes = new Map<string, (data: number[] | null) => void>();
    w.benchPush = (role, data) => pushes.get(role)?.(data);
    const portFor = (role: string) => {
      let readable: ReadableStream<Uint8Array> | null = null;
      let writable: WritableStream<Uint8Array> | null = null;
      return {
        get readable() {
          return readable;
        },
        get writable() {
          return writable;
        },
        open: async () => {
          readable = new ReadableStream<Uint8Array>({
            start: (controller) => {
              pushes.set(role, (data) => {
                if (data) controller.enqueue(Uint8Array.from(data));
                else controller.close();
              });
            },
          });
          writable = new WritableStream<Uint8Array>({
            write: (bytes) => w.benchWrite(role, Array.from(bytes)),
          });
          await w.benchOpen(role);
        },
        close: async () => {
          pushes.delete(role);
          await w.benchClose(role);
        },
      };
    };
    Object.defineProperty(navigator, 'serial', {
      value: { requestPort: () => Promise.resolve(portFor(w.benchNext)) },
    });
  });
}

const choose = (page: Page, role: Role): Promise<void> =>
  page.evaluate((r) => {
    (window as unknown as { benchNext: string }).benchNext = r;
  }, role);

async function newRepeater(page: Page): Promise<void> {
  console.log('\n== a new repeater over USB, in LabLand');
  await page.goto(`${URL_BASE}/?lab#${LABBY}`);
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();
  await page.getByRole('button', { name: 'Continue to regions' }).click();
  await page.getByRole('button', { name: 'Continue to send' }).click();
  await page.getByLabel('Admin password').fill('password');
  await choose(page, 'repeater');
  const started = Date.now();
  await page.getByRole('button', { name: 'Connect by USB and send' }).click();
  await page.getByRole('heading', { name: 'Before sending' }).waitFor({ timeout: 200_000 });
  console.log(`  read in ${String(Math.round((Date.now() - started) / 1000))} s`);
  console.log(
    `  ${(await page.locator('main').innerText())
      .split('\n')
      .filter((l) => /Firmware|dBm/.test(l))
      .join(' | ')}`,
  );
  await page.getByRole('button', { name: 'Send with these' }).click();
  await page.getByRole('heading', { name: /is set up$/ }).waitFor({ timeout: 120_000 });
  console.log(
    `  ${await page.getByRole('heading', { name: /is set up$/ }).innerText()} (${String(Math.round((Date.now() - started) / 1000))} s)`,
  );
}

async function existingRepeater(page: Page): Promise<void> {
  console.log('\n== a running repeater over the mesh, the companion by USB');
  await page.goto(`${URL_BASE}/?lab`);
  await page.getByRole('button', { name: /Existing repeater/ }).click();
  await choose(page, 'companion');
  await page.getByRole('button', { name: 'Connect by USB' }).click();
  await page.getByRole('heading', { name: 'Which repeater?' }).waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: /LAB-/ }).first().click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await page.getByRole('heading', { name: /LAB-/ }).waitFor({ timeout: 120_000 });
  console.log(
    `  logged in and read: ${await page.getByRole('heading', { name: /LAB-/ }).first().innerText()}`,
  );
  const send = page.getByRole('button', { name: /^Tune and send/ });
  await send.waitFor({ timeout: 60_000 });
  console.log(`  ${await send.innerText()}`);
  await send.click();
  const end = page.getByRole('heading', { name: /is updated$/ });
  await end.waitFor({ timeout: 400_000 });
  console.log(`  ${await end.innerText()}`);
}

const devices = await findDevices();
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
let failed = false;
try {
  await wait(3000);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', (error) => {
    console.log(`page error: ${error.message}`);
  });
  await bridge(page, devices);
  try {
    if (which !== 'existing') await newRepeater(page);
    if (which !== 'new') await existingRepeater(page);
  } catch (error) {
    failed = true;
    console.log(`FAILED: ${(error as Error).message.split('\n')[0] ?? ''}`);
    await page.screenshot({ path: '.bench/browser-failed.png' });
    console.log('  screenshot: .bench/browser-failed.png');
  }
  await browser.close();
} finally {
  server.kill();
}
process.exitCode = failed ? 1 : 0;
