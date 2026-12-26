// An existing repeater over the mesh, steps 1 to 4 (chapter 07, UI-70 to UI-76). The companion
// and repeater are simulated from the firmware source in Node, and the page reaches them through a
// Web Bluetooth of its own.
import type { Page } from '@playwright/test';
import { SimulatedCompanion, type CompanionOptions } from '../test/companion';
import { SimulatedClock } from '../test/firmware';
import { expect, test } from './site';

/** The page's `navigator.bluetooth`; each write is answered by the companion in Node. */
async function pairWith(
  page: Page,
  options: CompanionOptions = {},
  /** ms the radio takes to answer each frame, to watch a reading go. */
  delay = 0,
): Promise<SimulatedCompanion> {
  const companion = new SimulatedCompanion(new SimulatedClock(), options);
  let heard: number[][] = [];
  companion.link.listen((frame) => {
    if (frame) heard.push([...frame]);
  });
  await page.exposeFunction('bluetoothWrite', async (frame: number[]) => {
    heard = [];
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    await companion.link.write(Uint8Array.from(frame));
    return heard;
  });
  await page.addInitScript(() => {
    const write = (
      window as unknown as { bluetoothWrite: (frame: number[]) => Promise<number[][]> }
    ).bluetoothWrite;
    const fromCompanion = Object.assign(new EventTarget(), {
      value: null as DataView | null,
      startNotifications: () => Promise.resolve(fromCompanion),
    });
    const toCompanion = {
      writeValue: async (frame: Uint8Array) => {
        for (const answer of await write([...frame])) {
          fromCompanion.value = new DataView(Uint8Array.from(answer).buffer);
          fromCompanion.dispatchEvent(new Event('characteristicvaluechanged'));
        }
      },
    };
    const device = Object.assign(new EventTarget(), {
      gatt: {
        connected: true,
        connect: () =>
          Promise.resolve({
            getPrimaryService: () =>
              Promise.resolve({
                getCharacteristic: (uuid: string) =>
                  Promise.resolve(uuid.startsWith('6e400002') ? toCompanion : fromCompanion),
              }),
          }),
        disconnect: () => undefined,
      },
    });
    Object.defineProperty(navigator, 'bluetooth', {
      value: { requestDevice: () => Promise.resolve(device) },
    });
  });
  return companion;
}

async function toPick(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /Existing repeater/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Change a repeater without climbing up to it' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Connect by Bluetooth' }).click();
  await expect(page.getByRole('heading', { name: 'Which repeater?' })).toBeVisible();
}

test('connects, logs in, reads, and shows what it read', { tag: '@wide' }, async ({ page }) => {
  const companion = await pairWith(page, { name: 'Pocket T1000', millivolts: 3920 });
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toPick(page);
  // UI-71, MESH-16.
  await expect(page.getByText('Pocket T1000 connected · 3.92 V · 77 %')).toBeVisible();
  await expect(page.getByText('Your companion has heard 1 repeater.')).toBeVisible();
  await expect(page.getByText('shares its position · in direct range')).toBeVisible();

  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();

  await expect(page.getByRole('heading', { name: 'NO-5003 Fløyen' })).toBeVisible();
  await expect(page.getByText(/MeshCore v1\.18\.0 · in direct range · uptime 1 h/)).toBeVisible();
  await expect(page.getByText(/Bergen.*\(from its advert\)/)).toBeVisible();
  // MESH-141: the history, with each reply, in the console (UI-80).
  await page.getByRole('tab', { name: 'Console' }).click();
  await expect(page.getByRole('list', { name: 'History' })).toContainText('get radio');
  // MESH-61, MESH-62: owner info is read when asked, not after the login.
  expect(companion.sent.some((line) => line.endsWith('|get owner.info'))).toBe(false);
  for (const command of ['get lat', 'get lon', 'gps advert']) {
    expect(companion.sent.some((line) => line.endsWith(`|${command}`))).toBe(false);
  }
});

test('moves the repeater’s place, and the review follows it (UI-76, MESH-76)', async ({ page }) => {
  const companion = await pairWith(page, { name: 'Pocket T1000', millivolts: 3920 });
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toPick(page);
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await page.getByRole('button', { name: 'Update repeater location' }).click();
  await page.getByRole('combobox').fill('nesttun');
  await page.getByRole('option').first().getByRole('button').click();
  // The search closes, and the rows are back with the new place's name.
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await expect(page.getByText(/\(where you put it\)/)).toBeVisible();
  await expect(page.getByText('NO-5221 Fløyen')).toBeVisible();
  // MESH-87: the position row now has a new value, ticked, from not read, and never zero.
  await expect(page.getByRole('checkbox', { name: 'Position' })).toBeChecked();
  await expect(page.locator('li', { hasText: 'Position' })).toContainText(/not read→\d+\.\d+°/);
  await expect(page.getByText('0.00000°')).toHaveCount(0);
});

test('says when a login is answered as guest, or not at all (MESH-32, MESH-37)', async ({
  page,
}) => {
  await pairWith(page, { path: null });
  await toPick(page);
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  // MESH-35: without a known path, it floods, and says so.
  await expect(page.getByText(/The login goes as a flood/)).toBeVisible();
  await page.getByLabel('Admin password').fill('guest');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await expect(page.getByRole('heading', { name: 'Logged in as guest' })).toBeVisible();

  await page.getByRole('button', { name: 'Try another password' }).click();
  await page.getByLabel('Admin password').fill('wrong');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await expect(
    page.getByRole('heading', { name: 'NO-5003 Fløyen did not answer the login' }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Nothing was changed on it.')).toBeVisible();
  await expect(page.getByText('a wrong password;')).toBeVisible();
  await page.getByRole('button', { name: 'Back to the list' }).click();
  await expect(page.getByRole('heading', { name: 'Which repeater?' })).toBeVisible();
});

test('remembers a password only when ticked, after a login as admin (MESH-31)', async ({
  page,
}) => {
  await pairWith(page);
  await toPick(page);
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByLabel('Remember it for this repeater, in this browser.').check();
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await expect(page.getByRole('heading', { name: 'NO-5003 Fløyen' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the list' }).click();
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await expect(page.getByLabel('Admin password')).toHaveValue('password');
  await page.getByLabel('Remember it for this repeater, in this browser.').uncheck();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test('says when the companion is lost, and offers to connect again (MESH-13)', async ({ page }) => {
  const companion = await pairWith(page);
  await toPick(page);
  companion.lose();
  // The loss reaches the page with its next write.
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await expect(page.getByText(/The companion was lost/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect again' })).toBeVisible();
});

async function toReview(page: Page): Promise<void> {
  await toPick(page);
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await expect(page.getByRole('tab', { name: 'Guided' })).toBeVisible();
}

test(
  'reviews, sends what is ticked, and says it is updated (MESH-80 to MESH-116, UI-77 to UI-83)',
  { tag: '@wide' },
  async ({ page }) => {
    // Up 100 hours: the neighbours are not asked first, and the table is read once (TIME-21, TIME-31).
    const companion = await pairWith(page, { upSeconds: 100 * 3600 });
    companion.repeater.settings.set('lat', '60.3975');
    companion.repeater.settings.set('lon', '5.3245');
    await toReview(page);
    // UI-77: what differs, ticked as MESH-80 to MESH-87 say; timing among them (TIME-10).
    // A repeater that shares nothing keeps its stored position: no row offers zero (MESH-87).
    await expect(page.getByText('6 changes', { exact: true })).toBeVisible();
    // MESH-87: the position is a row like power: not read until asked, nothing to send.
    await expect(page.locator('li', { hasText: 'Position' })).toContainText('not read');
    await expect(page.getByRole('checkbox', { name: 'Position' })).not.toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Timing' })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Routing' })).toBeChecked();
    // MESH-92: unticking leaves the repeater's own value.
    await page.getByRole('checkbox', { name: 'Adverts' }).uncheck();
    // UI-78, TIME-15.
    await page.getByRole('button', { name: 'Tune and send 5 changes' }).click();
    // TIME-60: what it found goes straight into the run, with no pause to confirm; 0 neighbours is
    // the table's first row.
    await expect(page.locator('[data-outcome]')).toBeVisible();
    const sent = companion.sent.map((line) => line.replace(/^..\|/, ''));
    expect(sent).toContain('set path.hash.mode 1');
    expect(sent).toContain('region save');
    expect(sent.some((line) => line.startsWith('set flood.advert.interval'))).toBe(false);
    // TIME-66, MESH-110: the delays in their place, after `clock sync`.
    const from = sent.indexOf('clock sync');
    expect(sent.slice(from, from + 4)).toEqual([
      'clock sync',
      'set txdelay 1.2',
      'set direct.txdelay 0.6',
      'set rxdelay 3',
    ]);
  },
);

test('tunes its timing from the neighbours it hears, in rounds, and goes on (TIME-30 to TIME-62, UI-81)', async ({
  page,
}) => {
  // Up an hour, so its neighbours are asked (TIME-20); a fast radio makes the silence 3 s (TIME-35).
  const near = (i: number) => ({ key: `${String(i)}a`.repeat(8), heardAgo: 120, snr: 6 });
  const companion = await pairWith(page, {
    upSeconds: 3600,
    neighbours: [near(1), near(2), { key: 'cd'.repeat(8), heardAgo: 9 * 24 * 3600, snr: 4 }],
    discovers: [near(3), near(4)],
    repeater: { replies: { 'get radio': '> 869.618,250,7,8' } },
  });
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toReview(page);
  const timing = page.locator('li', { hasText: 'Timing' }).first();
  await timing.getByRole('button', { name: 'Edit' }).click();
  await expect(timing).toContainText('asks its neighbours first');
  await page.getByRole('button', { name: /^Tune and send/ }).click();
  await expect(page.getByRole('heading', { name: 'Tuning its timing' })).toBeVisible();
  await expect(page.getByText('Nothing sent yet')).toBeVisible();
  // Each phase has its own bar, which starts at 0, not where the reading ended (UI-15).
  const bar = page.getByRole('progressbar', { name: 'Tuning its timing' });
  await expect(bar).toHaveAttribute('aria-valuenow', /^[0-5]$/);
  await expect(page.getByText(/Round 1 of up to 4/)).toBeVisible();
  // Two rounds: the second finds nobody new (TIME-37). It goes on to send by itself (TIME-60).
  await expect(page.locator('[data-outcome]')).toBeVisible({
    timeout: 60_000,
  });
  expect(companion.sent.filter((line) => line.endsWith('discover.neighbors'))).toHaveLength(2);
  // 4 neighbours count (the old one does not, TIME-57): the delays for 4 are sent.
  const sent = companion.sent.map((line) => line.replace(/^..\|/, ''));
  expect(sent.some((line) => line.startsWith('set txdelay'))).toBe(true);
});

test('skips the timing where tuning fails, sends the rest, and says so (TIME-41, TIME-63, UI-81)', async ({
  page,
}) => {
  // `discover.neighbors` is not answered, so tuning fails.
  const companion = await pairWith(page, {
    upSeconds: 3600,
    drops: (command) => command === 'discover.neighbors',
    repeater: { replies: { 'get radio': '> 869.618,250,7,8' } },
  });
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toReview(page);
  await page.getByRole('button', { name: /^Tune and send/ }).click();
  await expect(page.locator('[data-outcome]')).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    page.getByText('Its timing was not tuned: it did not answer `discover.neighbors`.'),
  ).toBeVisible();
  const sent = companion.sent.map((line) => line.replace(/^..\|/, ''));
  expect(sent.some((line) => line.includes('txdelay'))).toBe(false);
  expect(sent).toContain('region save');
});

test('reads a row when asked, and edits it (MESH-62, MESH-92)', async ({ page }) => {
  await pairWith(page);
  await toReview(page);
  const power = page.locator('li', { hasText: 'Transmit power' });
  await power.getByRole('button', { name: 'Read' }).click();
  await expect(power).toContainText('22 dBm');
  // MESH-104: the choice starts at its own power; lowering it is warned about (MESH-105).
  await power.getByLabel('22 dBm').fill('14');
  await expect(power).toContainText('may no longer be heard');
  await expect(page.getByRole('checkbox', { name: 'Transmit power' })).toBeChecked();
});

test('moves between the tabs with the arrows, and the console sends as typed (UI-75, MESH-140, MESH-143)', async ({
  page,
}) => {
  const companion = await pairWith(page);
  await toReview(page);
  await page.getByRole('tab', { name: 'Guided' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Console' })).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Command').fill('get name');
  await page.locator('form').getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('list', { name: 'History' })).toContainText('get name');
  // MESH-140: as typed, without a tag.
  expect(companion.sent).toContain('get name');
  await page.getByLabel('Command').fill('set tx 30');
  await page.locator('form').getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toContainText('can damage an amplified board');
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(companion.sent).not.toContain('set tx 30');
  await page.getByLabel('Command').fill('get acl');
  await expect(page.getByText('This works only over USB.')).toBeVisible();
});

test(
  'lines the status line up with the card’s text, and says what a review should (UI-71, UI-77, UI-79)',
  { tag: '@wide' },
  async ({ page }) => {
    const companion = await pairWith(page, { name: 'Pocket T1000', millivolts: 3920 });
    companion.repeater.settings.set('lat', '60.3975');
    companion.repeater.settings.set('lon', '5.3245');
    await toReview(page);
    const left = (selector: string) =>
      page.evaluate(
        (one) => document.querySelector(one)?.getBoundingClientRect().left ?? -1,
        selector,
      );
    const text = await left('h1.name');
    expect(await left('header ol')).toBe(text);
    expect(await left('header .line')).toBe(text);
    // The default region by its name and code, the regions as missing, the owner info unset.
    const defaults = page.locator('li', { hasText: 'Default region' }).first();
    await expect(defaults).toContainText('none→Norway (no)');
    await expect(page.getByText('0 regions')).toHaveCount(0);
    await expect(page.getByText('9 regions for this spot')).toBeVisible();
    // Owner info is read when asked (MESH-62, MESH-89), and then says why it is worth setting.
    const owner = page.locator('li', { hasText: 'Owner info' });
    await expect(owner).toContainText('not read');
    await owner.getByRole('button', { name: 'Read' }).click();
    await expect(owner).toContainText('not set');
    await expect(
      page.getByText('Contact / antenna and transmit power / power supply.'),
    ).toBeVisible();
    await owner.getByRole('button', { name: 'Done' }).click();
    await expect(
      page.getByText('Not set: others who hear it have no way to reach you.'),
    ).toBeVisible();
    await expect(page.getByText('Update repeater location')).toBeVisible();
    await expect(page.getByText('Who it hears')).toHaveCount(0);
    await expect(page.getByText('Test the path')).toHaveCount(0);
    await expect(page.getByText('How it fares')).toHaveCount(0);
    // The regions tab: the airport once, and that all are missing.
    await page.getByRole('tab', { name: 'Regions' }).click();
    await expect(page.getByText('All 9 regions for this spot are missing.')).toBeVisible();
    await expect(page.getByText(/Flesland airport/)).toHaveCount(0);
    await expect(page.getByText(/Bergen Airport, Flesland/)).toBeVisible();
    // The console: its prompt is in the log's box.
    await page.getByRole('tab', { name: 'Console' }).click();
    const [log, prompt] = await Promise.all([
      page.getByRole('list', { name: 'History' }).boundingBox(),
      page.locator('.prompt').boundingBox(),
    ]);
    expect(Math.abs((log?.y ?? 0) + (log?.height ?? 0) - (prompt?.y ?? -9))).toBeLessThanOrEqual(1);
    expect(await page.getByLabel('Command').evaluate((el) => getComputedStyle(el).fontSize)).toBe(
      '16px',
    );
    await expect(page.getByText('↳ 869.618 MHz · 62.5 kHz · SF8 · coding rate 8')).toBeVisible();
  },
);

test('says why sending is slow, and what was answered when done (UI-81, UI-83, MESH-132)', async ({
  page,
}) => {
  const companion = await pairWith(page, { upSeconds: 100 * 3600 });
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toReview(page);
  await page.getByRole('button', { name: /^Tune and send/ }).click();
  await expect(page.locator('[data-outcome]')).toBeVisible();
  await expect(page.getByText('Every line got the answer it should.')).toBeVisible();
  // REG-29: the regions read again after saving are said to match the plan.
  await expect(page.getByText(/read again after saving, match the plan/)).toBeVisible();
  await expect(
    page.getByText('Other radios learn of the change from its next advert'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Send an advert' }).click();
  await expect(page.getByText(/^Sent \(OK - Advert sent\)\. Your companion heard it/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Send another' })).toBeVisible();
  // UI-80, UI-83: the console stays, with what was sent in its log, and answers.
  await page.getByRole('tab', { name: 'Console' }).click();
  await expect(page.getByRole('list', { name: 'History' })).toContainText('region save');
  await page.getByLabel('Command').fill('get radio');
  await page.locator('form').getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('list', { name: 'History' })).toContainText('869.6179809');
});

test('says the tested versions and the PIN before the pick (UI-70)', async ({ page }) => {
  await pairWith(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Existing repeater/ }).click();
  await page.getByRole('button', { name: 'Tested versions' }).click();
  await expect(page.getByRole('heading', { name: 'Tested with' })).toBeVisible();
});

test('draws no region on the Regions tab until an eye is pressed (MAP-30, MAP-37)', async ({
  page,
}) => {
  await pairWith(page);
  await toReview(page);
  await page.getByRole('tab', { name: 'Regions' }).click();
  const map = page.locator('.map');
  await expect(page.getByRole('heading', { name: 'Resulting regions it serves' })).toBeVisible();
  await expect(map).toHaveAttribute('data-lit', '0');
  const view = () => map.evaluate((el: HTMLElement) => el.dataset.view ?? '');
  await expect.poll(view).not.toBe('');
  const start = await view();
  const eye = page.getByRole('button', { name: /show on the map/ }).first();
  await eye.click();
  await expect(map).not.toHaveAttribute('data-lit', '0');
  // MAP-30: a region lit is framed; unlit again, the map eases back to where it was.
  await expect.poll(view).not.toBe(start);
  await eye.click();
  await expect(map).toHaveAttribute('data-lit', '0');
  await expect.poll(view, { timeout: 15_000 }).toBe(start);
  await page.getByRole('tab', { name: 'Guided' }).click();
  await expect(map).toHaveAttribute('data-lit', '0');
});

test('on a phone the console’s prompt stays in view above the foot (UI-80)', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'a phone’s sheet');
  await pairWith(page);
  await toReview(page);
  await page.getByRole('tab', { name: 'Console' }).click();
  const height = page.viewportSize()?.height ?? 0;
  // The sheet is raised and settles, so the prompt is polled for.
  await expect
    .poll(async () => {
      const prompt = await page.locator('.prompt').boundingBox();
      const foot = await page.getByRole('button', { name: 'Back to the list' }).boundingBox();
      const bottom = (prompt?.y ?? 0) + (prompt?.height ?? 0);
      return (prompt?.y ?? -1) >= 0 && bottom <= (foot?.y ?? 0) && bottom <= height;
    })
    .toBe(true);
  // The signal and the time are one piece, never split over two lines.
  for (const when of await page.locator('.when').all()) {
    expect((await when.boundingBox())?.height ?? 0).toBeLessThan(24);
  }
});

test('the commands to send share the console’s terminal look (UI-80)', async ({ page }) => {
  await pairWith(page);
  await toReview(page);
  await page.getByText('Commands to send').click();
  const look = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.backgroundColor, s.color, s.borderRadius, s.fontFamily];
      });
  const lines = await look('ol.lines');
  await page.getByRole('tab', { name: 'Console' }).click();
  expect(await look('.terminal')).toEqual(lines);
});

test('the reading’s log has its height from the start, so the card stays still, and shows the newest line (MESH-69, UI-15)', async ({
  page,
}) => {
  await pairWith(page, {}, 400);
  await toPick(page);
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  const state = () =>
    page.evaluate(() => {
      const card = document.querySelector('main')?.getBoundingClientRect();
      const log = document.querySelector<HTMLElement>('ol.log');
      const last = log?.lastElementChild?.getBoundingClientRect();
      const box = log?.getBoundingClientRect();
      return {
        card: Math.round(card?.height ?? 0),
        log: Math.round(log?.clientHeight ?? 0),
        lines: log?.children.length ?? 0,
        isLastInView: !!last && !!box && last.bottom <= box.bottom + 1 && last.top >= box.top - 1,
        isAtEnd: !!log && log.scrollTop + log.clientHeight >= log.scrollHeight - 2,
        bottom: card?.bottom ?? 0,
      };
    });
  await expect.poll(async () => (await state()).lines).toBeGreaterThan(0);
  // MESH-114: how far, what is asked, the time, and each line's round trip.
  await expect(page.locator('.stats')).toContainText(/\d+ of about 10/);
  await expect(page.locator('.stats')).toContainText(/\d+ s/);
  await expect(page.locator('.stats .working')).toBeVisible();
  await expect(page.locator('ol.log li small.num').first()).toHaveText(/^\d+\.\d s$/);
  const first = await state();
  await expect.poll(async () => (await state()).lines).toBeGreaterThan(first.lines + 4);
  const later = await state();
  // The same card and log after the first and a late line; the newest is in view.
  expect(later.card).toBe(first.card);
  expect(later.log).toBe(first.log);
  expect(later.bottom).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
  await expect
    .poll(async () => {
      const now = await state();
      return now.isLastInView && now.isAtEnd;
    })
    .toBe(true);
});

test('a repeater chosen as on the map comes into view in a long list, selected (UI-72, MAP-57)', async ({
  page,
}) => {
  const others = Array.from({ length: 120 }, (_, i) => ({
    key: `${(0x10 + i).toString(16).padStart(2, '0')}${'ab'.repeat(31)}`,
    name: `NO-${String(6000 + i)} Test ${String(i)}`,
    at: { lat: 60.2 + (i % 12) * 0.03, lon: 5.1 + Math.floor(i / 12) * 0.04 },
  }));
  await pairWith(page, { others });
  await toPick(page);
  const row = page.getByRole('button', { name: /NO-6100 Test 100/ });
  await expect(row).toHaveCount(1);
  // As the map's press does: chosen by the page, with no scrolling of the list by the user.
  await row.dispatchEvent('click');
  await expect(row).toHaveAttribute('aria-current', 'true');
  await expect(row).toBeInViewport({ ratio: 0.9 });
});

test('the working ring shows from Log in until the review, never between commands (MESH-114)', async ({
  page,
}) => {
  await pairWith(page, {}, 300);
  await toPick(page);
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await expect(page.locator('.working')).toBeVisible();
  // Sampled every 100 ms until the review appears: every sample has the ring, logging in too.
  let samples = 0;
  for (let i = 0; i < 600; i++) {
    const seen = await page.evaluate(() => ({
      ring: document.querySelector('.working') !== null,
      review: document.querySelector('[role="tab"]') !== null,
    }));
    if (seen.review) break;
    samples++;
    expect(seen.ring).toBe(true);
    await page.waitForTimeout(100);
  }
  expect(samples).toBeGreaterThan(20);
});

test('the command waiting for its answer is the last line of the log, and turns into its answer in place (UI-80)', async ({
  page,
}) => {
  await pairWith(page, {}, 500);
  await toPick(page);
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  const last = page.locator('ol.log > li').last();
  await expect(last).toHaveAttribute('aria-busy', 'true');
  // Three dots, no seconds and no time on a line that waits.
  await expect(last.locator('.typing i')).toHaveCount(3);
  await expect(last.locator('time, .num')).toHaveCount(0);
  const command = await last.locator('code').first().innerText();
  // The same line, answered: no longer busy, with its reply and round trip.
  const same = page
    .locator('ol.log > li')
    .filter({ has: page.locator('code', { hasText: command }) });
  await expect(same.first()).not.toHaveAttribute('aria-busy', 'true');
  await expect(same.first().locator('.typing')).toHaveCount(0);
  // No clock time on any line (UI-80); the round trip stays.
  await expect(page.locator('ol.log time')).toHaveCount(0);
  await expect(same.first().locator('.num')).toHaveCount(1);
});

test('after About and back, a running repeater’s review holds its content (UI-15, UI-23)', async ({
  page,
}) => {
  await pairWith(page);
  await toReview(page);
  await page.getByRole('link', { name: 'About' }).click();
  await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
  await expect(page.getByRole('tab', { name: 'Guided' })).toBeVisible();
  // As tall as its content or as the window allows, with the foot in the window.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const main = document.querySelector('main');
        const body = main?.querySelector('.body');
        const foot = main?.querySelector('.foot')?.getBoundingClientRect();
        const box = main?.getBoundingClientRect();
        if (!main || !body || !foot || !box) return false;
        const isBodyCut = body.scrollHeight > body.clientHeight + 1;
        const isAtMost = box.bottom <= innerHeight + 1;
        return (
          foot.bottom <= box.bottom + 1 &&
          isAtMost &&
          (!isBodyCut || box.height > innerHeight * 0.5)
        );
      }),
    )
    .toBe(true);
});

/** The bar's fill as a share of its track, now. */
const fillOf = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const fill = document.querySelector('[role="progressbar"]')?.firstElementChild;
    return fill ? new DOMMatrixReadOnly(getComputedStyle(fill).transform).a : -1;
  });

test('the sending bar starts at 0, after reading with no tuning and after tuning (UI-15)', async ({
  page,
}) => {
  const companion = await pairWith(page, { upSeconds: 100 * 3600 }, 250);
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toReview(page);
  // Timing unticked: no tuning.
  await page.getByRole('checkbox', { name: 'Timing' }).uncheck();
  await page.getByRole('button', { name: /^Send \d+ changes?$/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Sending over the mesh' })).toBeVisible();
  expect(await fillOf(page)).toBeLessThanOrEqual(0.05);
});

test('the sending bar starts at 0 after tuning, and the reading’s at 0 (UI-15)', async ({
  page,
}) => {
  const companion = await pairWith(page, { upSeconds: 100 * 3600 }, 250);
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toPick(page);
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await expect(page.getByRole('progressbar', { name: 'Reading its settings' })).toBeVisible();
  expect(await fillOf(page)).toBeLessThanOrEqual(0.05);
  await expect(page.getByRole('tab', { name: 'Guided' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /^Tune and send/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Sending over the mesh' })).toBeVisible();
  expect(await fillOf(page)).toBeLessThanOrEqual(0.05);
});

test('tuning’s bar and log are its own, also when it only reads the table (UI-81, TIME-31)', async ({
  page,
}) => {
  // As on a real repeater: slow answers, the first `region` unanswered, up long enough to read once.
  const near = (i: number) => ({ key: `${String(i)}a`.repeat(8), heardAgo: 120, snr: 6 });
  const companion = await pairWith(
    page,
    {
      upSeconds: 100 * 3600,
      neighbours: Array.from({ length: 25 }, (_, i) => near(i + 1)),
      drops: (command, sending) => command === 'region' && sending === 0,
    },
    300,
  );
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toPick(page);
  await page.getByRole('button', { name: /NO-5003 Fløyen/ }).click();
  await page.getByLabel('Admin password').fill('password');
  await page.getByRole('button', { name: 'Log in and read its settings' }).click();
  await expect(page.getByRole('tab', { name: 'Guided' })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: /^Tune and send/ }).click();
  const bar = page.getByRole('progressbar', { name: 'Tuning its timing' });
  await expect(bar).toBeVisible();
  const share = () =>
    page.evaluate(() => {
      const fill = document.querySelector(
        '[role="progressbar"][aria-label="Tuning its timing"]',
      )?.firstElementChild;
      return fill ? new DOMMatrixReadOnly(getComputedStyle(fill).transform).a : -1;
    });
  // Not the reading's full bar; a slow machine sees it a page or two late.
  expect(await share()).toBeLessThanOrEqual(0.3);
  // Its log holds its own lines, not the reading's.
  const first = page.locator('ol.log > li').first();
  await expect(first.locator('code').first()).toHaveText('neighbours');
  // And it moves forward by the pages read, never back.
  let before = await share();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(250);
    if ((await page.getByRole('progressbar', { name: 'Tuning its timing' }).count()) === 0) break;
    const now = await share();
    if (now < 0) break;
    expect(now).toBeGreaterThanOrEqual(before - 0.001);
    before = now;
  }
});

test('after a run the review shows what the repeater has: a check mark, nothing ticked, timing tuned just now (UI-83, MESH-116)', async ({
  page,
}) => {
  const companion = await pairWith(page, { upSeconds: 100 * 3600 });
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toReview(page);
  await page.getByRole('button', { name: /^Tune and send/ }).click();
  await expect(page.locator('[data-outcome]')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('tab', { name: 'Guided' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-outcome] .check')).toBeVisible();
  await expect(page.getByText('Every line got the answer it should.')).toBeVisible();
  // Nothing differs, so nothing is ticked, and timing says it was just tuned.
  await expect(page.locator('li input[type="checkbox"]:checked')).toHaveCount(0);
  await expect(page.locator('li', { hasText: 'Timing' }).first()).toContainText('tuned just now');
  await expect(page.getByText('0 changes', { exact: true })).toBeVisible();
  // The Console and Regions tabs stay.
  await expect(page.getByRole('tab', { name: 'Console' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Regions' })).toBeVisible();
});

test('what did not get its answer stays ticked and failed, and Try again sends only it (UI-83)', async ({
  page,
}) => {
  // The first answer to `set advert.interval` is one that is neither OK nor an error.
  const replies: Record<string, string | null> = { 'set flood.advert.interval 74': 'hm' };
  const companion = await pairWith(page, { upSeconds: 100 * 3600, repeater: { replies } });
  companion.repeater.settings.set('lat', '60.3975');
  companion.repeater.settings.set('lon', '5.3245');
  await toReview(page);
  await page.getByRole('button', { name: /^Tune and send/ }).click();
  await expect(page.locator('[data-outcome]')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Not every line got the answer it should.')).toBeVisible();
  const adverts = page.locator('li', { hasText: 'Adverts' }).first();
  await expect(adverts).toContainText('answered unexpectedly');
  await expect(adverts.getByRole('checkbox')).toBeChecked();
  await expect(page.locator('li input[type="checkbox"]:checked')).toHaveCount(1);
  const before = companion.sent.length;
  // Answered properly now, the retry sends just that line.
  delete replies['set flood.advert.interval 74'];
  await page.getByRole('button', { name: 'Try again (1)' }).click();
  await expect(page.getByText('Every line got the answer it should.')).toBeVisible({
    timeout: 30_000,
  });
  const again = companion.sent.slice(before).map((line) => line.replace(/^..\|/, ''));
  expect(again.filter((line) => line.startsWith('set '))).toEqual(['set flood.advert.interval 74']);
});
