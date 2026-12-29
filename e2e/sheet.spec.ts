// A phone's sheet: how much of the window it takes, and how a finger moves it (UI-03).
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './site';

const share = (page: Page): Promise<number> =>
  page.evaluate(
    () => (document.querySelector('main')?.getBoundingClientRect().height ?? 0) / innerHeight,
  );

/** A finger from one point to another, in steps, as a swipe is. */
async function swipe(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const at = (step: number) => [
    { x: from[0] + ((to[0] - from[0]) * step) / 8, y: from[1] + ((to[1] - from[1]) * step) / 8 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let step = 1; step <= 8; step++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(step) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function toRegions(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /New repeater/ }).click();
  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('option').first().getByRole('button').click();
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();
  await page.getByRole('button', { name: 'Continue to regions' }).click();
}

test.skip(({ isMobile }) => !isMobile, 'a phone only');

test('takes its share of a phone, and the map has the room where it is the point', async ({
  page,
}) => {
  await page.goto('/');
  // The start is as high as its content, at most 80 %, with nothing left to scroll.
  await expect.poll(() => share(page)).toBeGreaterThan(0.5);
  expect(await share(page)).toBeLessThanOrEqual(0.81);
  const main = page.locator('main');
  expect(
    await main.evaluate((element) => element.scrollHeight - element.clientHeight),
  ).toBeLessThan(2);

  await page.getByRole('button', { name: /New repeater/ }).click();
  // The search is a first screen too: as high as its content, at most the start's share, not raised.
  await expect.poll(() => share(page)).toBeLessThan(0.85);
  const notice = page.getByText(/background did not come/);
  const opacity = () =>
    notice.evaluate((element) => getComputedStyle(element.closest('.top') ?? element).opacity);
  await expect(notice).toBeAttached();

  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('option').first().getByRole('button').click();
  await expect.poll(() => share(page)).toBeCloseTo(0.56, 1);
  await expect.poll(opacity).toBe('1');

  // No grip line: a finger on the head raises it.
  await expect(page.locator('.grip')).toHaveCount(0);
  const { height } = page.viewportSize() ?? { height: 0 };
  await swipe(page, [200, height * 0.44 + 28], [200, height * 0.44 - 120]);
  await expect.poll(() => share(page)).toBeCloseTo(0.95, 1);
});

test('a swipe up raises it before its content scrolls, and one in a dialog leaves it', async ({
  page,
}) => {
  await toRegions(page);
  await expect.poll(() => share(page)).toBeCloseTo(0.56, 1);
  const body = page.locator('main .body');
  const { y, height } = (await body.boundingBox()) ?? { y: 0, height: 0 };

  await swipe(page, [200, y + height - 20], [200, y + height - 170]);
  await expect.poll(() => share(page)).toBeCloseTo(0.95, 1);
  expect(await body.evaluate((element) => element.scrollTop)).toBe(0);

  await page.getByRole('button', { name: 'Limits' }).click();
  await swipe(page, [200, 300], [200, 500]);
  await expect.poll(() => share(page)).toBeCloseTo(0.95, 1);
});

test(
  'About scrolls at the first swipe, however short, and leaves the start as it was',
  { tag: '@core' },
  async ({ page }) => {
    await page.goto('/');
    await expect.poll(() => share(page)).toBeGreaterThan(0.5);
    await page.waitForTimeout(600);
    const start = await share(page);
    await page.getByRole('link', { name: 'About' }).click();
    // At rest, not still on its way up.
    await expect.poll(() => share(page)).toBeCloseTo(0.95, 2);
    const body = page.locator('main .body');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await swipe(page, [200, 700], [200, 620]);
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(20);
    await page.goBack();
    await expect.poll(() => share(page)).toBeCloseTo(start, 1);
  },
);

test('one long swipe raises it and goes on to scroll, and a short one raises it', async ({
  page,
}) => {
  await page.goto('/?p=countries');
  await expect.poll(() => share(page)).toBeCloseTo(0.56, 1);
  const body = page.locator('main .body');
  await expect
    .poll(() => body.evaluate((e) => e.scrollHeight - e.clientHeight))
    .toBeGreaterThan(400);
  const { height } = page.viewportSize() ?? { height: 0 };
  await swipe(page, [200, height - 30], [200, height - 80]);
  await expect.poll(() => share(page)).toBeCloseTo(0.95, 1);
  expect(await body.evaluate((element) => element.scrollTop)).toBe(0);

  await page.reload();
  await expect.poll(() => share(page)).toBeCloseTo(0.56, 1);
  await expect
    .poll(() => body.evaluate((e) => e.scrollHeight - e.clientHeight))
    .toBeGreaterThan(400);
  await swipe(page, [200, height - 30], [200, height - 30 - height * 0.45]);
  await expect.poll(() => share(page)).toBeCloseTo(0.95, 1);
  expect(await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(20);
});

test('a sheet opened at an answer further down stays there as it is raised (UI-03, UI-93)', async ({
  page,
}) => {
  await page.goto('/#link=1&task=companion&at=59.05328_10.03517');
  await expect(page.getByRole('heading', { name: 'Channels for Larvik' })).toBeVisible();
  await page.getByRole('link', { name: 'Countries' }).tap();
  await expect.poll(() => share(page)).toBeCloseTo(0.56, 1);
  const body = page.locator('main .body');
  const scrolled = () => body.evaluate((element) => element.scrollTop);
  await expect.poll(scrolled).toBeGreaterThan(100);
  await page.waitForTimeout(600);
  const before = await scrolled();
  const { height } = page.viewportSize() ?? { height: 0 };
  await swipe(page, [200, height - 60], [200, height - 110]);
  await expect.poll(() => share(page)).toBeCloseTo(0.95, 1);
  expect(await scrolled()).toBeCloseTo(before, 0);
});

test('follows the finger, settles where it is let go, and a tap does not move it', async ({
  page,
}) => {
  await toRegions(page);
  await expect.poll(() => share(page)).toBeCloseTo(0.56, 1);
  const { height } = page.viewportSize() ?? { height: 0 };
  const top = height * (1 - 0.56);

  // The head beside its links.
  await page.touchscreen.tap(100, top + 12);
  await page.waitForTimeout(500);
  expect(await share(page)).toBeCloseTo(0.56, 1);

  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: 100, y }],
    });
  await touch('touchStart', top + 12);
  for (const y of [top, top - 40, top - 80, top - 100]) await touch('touchMove', y);
  // Held: as high as the finger took it, between its two heights.
  expect(await share(page)).toBeCloseTo(0.56 + 112 / height, 2);
  // Held still, then let go: back to the nearest.
  await page.waitForTimeout(300);
  await touch('touchMove', top - 100);
  await page.waitForTimeout(150);
  await touch('touchEnd', top - 100);
  await expect.poll(() => share(page)).toBeCloseTo(0.56, 1);
});

/** Where the map looks, as the page says it once the map is still. */
const view = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => document.querySelector<HTMLElement>('.map')?.dataset.view);

test('the map stays where it is while the sheet is dragged (MAP-64)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Companion/ }).click();
  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('option').first().getByRole('button').click();
  await expect(page.getByRole('heading', { name: 'Channels for Bergen' })).toBeVisible();
  await expect.poll(() => view(page)).toBeTruthy();
  await page.waitForTimeout(2500);
  const before = await view(page);
  const main = page.locator('main');
  const top = async () => (await main.boundingBox())?.y ?? 0;
  await swipe(page, [200, (await top()) + 28], [200, (await top()) + 300]);
  await page.waitForTimeout(1200);
  await swipe(page, [200, (await top()) + 28], [200, (await top()) - 300]);
  await page.waitForTimeout(1200);
  expect(await view(page)).toBe(before);
});

test('pressing Pick on the map lowers the sheet to 22 %, and Cancel puts it back', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Companion/ }).click();
  await page.getByRole('combobox').waitFor();
  await page.waitForTimeout(800);
  const was = await share(page);
  await page.getByRole('button', { name: 'Pick on the map' }).click();
  await expect.poll(() => share(page)).toBeCloseTo(0.22, 1);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => share(page)).toBeCloseTo(was, 1);
});

test('on its side, it shows what it holds and its foot', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 320 });
  await toRegions(page);
  await expect(page.getByRole('button', { name: 'Continue to send' })).toBeInViewport();
});

test('Why regions scrolls both ways where it is, and a demo leaves what was pressed in view', async ({
  page,
}) => {
  await page.goto('/?p=why');
  const bars = page.locator('.bars button');
  await expect(bars.first()).toBeEnabled({ timeout: 30_000 });
  const body = page.locator('main .body');
  const scrolled = () => body.evaluate((element) => element.scrollTop);
  const { y, height } = (await body.boundingBox()) ?? { y: 0, height: 0 };
  /** How far down in the card it is. */
  const topOf = async (one: Locator) => ((await one.boundingBox())?.y ?? 0) - y;

  // Before any demo as well.
  await swipe(page, [200, y + height - 20], [200, y + 40]);
  await expect.poll(scrolled).toBeGreaterThan(50);
  expect(await share(page)).toBeCloseTo(0.56, 1);

  // The swipe glides on for a while.
  await page.waitForTimeout(1500);

  // Pressed in view, nothing moves under the finger.
  await body.evaluate((element) => {
    const demo = element.querySelector('.demo');
    element.scrollBy(
      0,
      (demo?.getBoundingClientRect().top ?? 0) - element.getBoundingClientRect().top - 40,
    );
  });
  const was = await topOf(bars.first());
  await bars.first().tap();
  await page.waitForTimeout(800);
  expect(Math.abs((await topOf(bars.first())) - was)).toBeLessThan(2);
  // Nor as the numbers of a demo above go, but for what is out of view.
  const without = page.getByRole('button', { name: 'Without it' });
  await without.scrollIntoViewIfNeeded();
  await without.tap();
  await page.waitForTimeout(800);
  await expect(without).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.count b').first()).toBeInViewport({ ratio: 1 });
  const down = await scrolled();

  // A swipe down in the content scrolls it back, and the sheet stays low.
  await swipe(page, [200, y + 60], [200, y + 60 + 100]);
  await page.waitForTimeout(600);
  expect(await scrolled()).toBeLessThan(down - 20);
  expect(await share(page)).toBeCloseTo(0.56, 1);

  // A swipe up scrolls it on, and does not raise the sheet over the map.
  const before = await scrolled();
  await swipe(page, [200, y + height - 20], [200, y + height - 120]);
  await page.waitForTimeout(600);
  expect(await scrolled()).toBeGreaterThan(before + 20);
  expect(await share(page)).toBeCloseTo(0.56, 1);

  // The head raises it, and the last demo, which is lowest in it, is seen once it has gone down.
  const head = (await page.locator('main').boundingBox())?.y ?? 0;
  await swipe(page, [200, head + 28], [200, head - 260]);
  await expect.poll(() => share(page)).toBeCloseTo(0.95, 1);
  const limited = page.getByRole('button', { name: 'With the limit' });
  await limited.scrollIntoViewIfNeeded();
  await limited.tap();
  await expect.poll(() => share(page)).toBeCloseTo(0.56, 1);
  await page.waitForTimeout(800);
  await expect(limited).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.count .lost')).toBeInViewport({ ratio: 1 });
});
