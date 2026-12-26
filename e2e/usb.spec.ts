// A new repeater over USB, on a simulated port (chapter 06, UI-53). The repeater is simulated from
// the firmware source in Node, and the page talks to it through a Web Serial of its own.
import type { Page } from '@playwright/test';
import { SimulatedClock, SimulatedRepeater, type RepeaterOptions } from '../test/firmware';
import { expect, test } from './site';

/** The page's `navigator.serial`; each write is answered by the repeater in Node. */
async function plugIn(page: Page, options: RepeaterOptions = {}): Promise<SimulatedRepeater> {
  const repeater = new SimulatedRepeater(new SimulatedClock(), options);
  let heard = '';
  repeater.port.listen((text) => {
    heard += text ?? '';
  });
  await page.exposeFunction('serialWrite', async (text: string) => {
    heard = '';
    await repeater.port.write(new TextEncoder().encode(text));
    return heard;
  });
  await page.addInitScript(() => {
    const write = (window as unknown as { serialWrite: (text: string) => Promise<string> })
      .serialWrite;
    let push: (bytes: Uint8Array) => void = () => undefined;
    const port = {
      open: () => Promise.resolve(),
      close: () => Promise.resolve(),
      readable: new ReadableStream<Uint8Array>({
        start: (controller) => {
          push = (bytes) => {
            controller.enqueue(bytes);
          };
        },
      }),
      writable: new WritableStream<Uint8Array>({
        write: async (bytes) => {
          const reply = await write(new TextDecoder().decode(bytes));
          if (reply !== '') push(new TextEncoder().encode(reply));
        },
      }),
    };
    Object.defineProperty(navigator, 'serial', {
      value: { requestPort: () => Promise.resolve(port) },
    });
  });
  return repeater;
}

async function toSend(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /New repeater/ }).click();
  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('option').first().getByRole('button').click();
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();
  await page.getByRole('button', { name: 'Continue to regions' }).click();
  await page.getByRole('button', { name: 'Continue to send' }).click();
  await expect(page.getByRole('heading', { name: 'Send to the node' })).toBeVisible();
}

test(
  'waits for a password, asks about power, sends and says it is set up',
  { tag: '@core' },
  async ({ page }) => {
    const repeater = await plugIn(page, { board: 'Heltec V4 OLED', tx: 22, powerSaving: true });
    await toSend(page);
    const connect = page.getByRole('button', { name: 'Connect by USB and send' });
    await expect(connect).toBeDisabled();
    await expect(page.getByText('Set an admin password at the top')).toBeVisible();

    await page.getByLabel('Admin password').fill('secret');
    // Shown as dots, copied as it is (USB-39, USB-40).
    await expect(page.locator('pre')).toContainText('password ••••••');
    await expect(page.locator('pre')).not.toContainText('secret');
    await connect.click();

    await expect(page.getByRole('heading', { name: 'Before sending' })).toBeVisible();
    await expect(page.getByText('Firmware: v1.18.0')).toBeVisible();
    await expect(page.getByLabel('10 dBm at the radio chip')).toBeVisible();
    await expect(page.getByText('about 22 dBm, 158 mW at the antenna')).toBeVisible();
    await expect(page.getByText(/^within the country’s limit of \d+ dBm, \d+ mW$/)).toBeVisible();
    await page.getByRole('button', { name: 'Send with these' }).click();

    await expect(page.getByRole('heading', { name: /is set up$/ })).toBeVisible();
    // Three numbered steps, two ways on with a line each, and no Back (UI-55).
    await expect(page.locator('ol.next > li')).toHaveCount(3);
    await expect(page.getByText('Starts again from the map.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveCount(0);
    expect(repeater.ran).toContain('set tx 10');
    expect(repeater.ran).toContain('password secret');
    expect(repeater.writes.at(-1)).toBe('powersaving on\rreboot\r');
    expect(repeater.isRestarted).toBe(true);
    await expect(page.getByText('secret')).toHaveCount(0);
    // The companion goes on with the same place (UI-55).
    await page.getByRole('button', { name: 'Set up your companion for this area' }).click();
    await expect(page.getByRole('heading', { name: /^Channels for / })).toBeVisible();
  },
);

test('says what was refused, and changed nothing (USB-20)', async ({ page }) => {
  const repeater = await plugIn(page, { role: 'room_server' });
  await toSend(page);
  await page.getByLabel('Don’t set a password').check();
  await page.getByRole('button', { name: 'Connect by USB and send' }).click();
  await expect(page.getByRole('heading', { name: 'Nothing was sent' })).toBeVisible();
  await expect(page.getByText(/It is not a repeater: it answers > room_server/)).toBeVisible();
  expect(repeater.ran).toEqual(['ver', 'get role']);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('stops at a refusal, says what that means, and offers the log (USB-33, USB-34)', async ({
  page,
}) => {
  const repeater = await plugIn(page, {
    board: 'Heltec V3',
    replies: { 'set dutycycle 10': 'ERROR: dutycycle must be 1-100' },
  });
  await toSend(page);
  await page.getByLabel('Don’t set a password').check();
  await page.getByRole('button', { name: 'Connect by USB and send' }).click();
  await expect(page.getByRole('heading', { name: 'Sending stopped' })).toBeVisible();
  await expect(page.getByText('At: set dutycycle 10')).toBeVisible();
  await expect(page.getByText('Sending again is safe.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy the log' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ask on Discord' })).toBeVisible();
  expect(repeater.isRestarted).toBe(false);
});

test('without Web Serial, sending is disabled and the commands can be copied (USB-01)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'serial', { value: undefined });
  });
  await toSend(page);
  await expect(page.getByText('This browser cannot reach USB ports')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect by USB and send' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Copy all' })).toBeEnabled();
});
