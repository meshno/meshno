// `Why regions` and `About`: cards over the map that keep the plan (UI-23, UI-90, UI-91).
import { expect, test } from './site';

const LINK = 'link=1&task=repeater&name=Skuteviken&at=60.39750,5.32450';

/** Past the story of `Why regions`, to its text and the mesh as it runs (UI-90). */
async function toText(page: import('@playwright/test').Page): Promise<void> {
  const live = page.getByRole('button', { name: 'See it live' });
  const on = page.getByRole('button', { name: /^(Skip|Next)$/ });
  await expect(live.or(on).first()).toBeVisible();
  while (!(await live.isVisible())) await on.click();
  await live.click();
}

test('plays its story by itself, a line at a time, and can be held (UI-90)', async ({ page }) => {
  test.slow();
  await page.goto('/?p=why');
  const title = page.locator('.caption h1');
  const line = page.locator('.caption .line');
  await expect(title).toHaveText('You send a message');
  await expect(line).toHaveText(/^You are in \S/, { timeout: 30_000 });
  await expect(page.locator('.map .bubble')).toHaveText('Anyone fishing by the river tonight?');
  // The map is the page's while it plays.
  await expect(page.getByRole('button', { name: 'Zoom in' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Messages' })).toHaveCount(0);
  await expect(line).toHaveText(/How far will it go/, { timeout: 30_000 });
  // Held, it stays; then it goes on by itself.
  await line.click();
  await expect(page.getByText('Paused. Press anywhere to go on.')).toBeVisible();
  await page.waitForTimeout(8000);
  await expect(title).toHaveText('You send a message');
  await page.keyboard.press(' ');
  await expect(title).toHaveText('A repeater repeats it', { timeout: 30_000 });
  // To a scene by its line, and past them all.
  await page.getByRole('button', { name: /^Go to 5:/ }).click();
  await expect(title).toHaveText('Scope it to a region');
  await page.getByRole('button', { name: 'Skip' }).click();
  const [without = 0, within = 0] = (await page.locator('dd').allInnerTexts()).map(parseFloat);
  expect(without).toBeGreaterThan(within * 10);
  await page.getByRole('button', { name: 'Watch again' }).click();
  await expect(title).toHaveText('You send a message');
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'New repeater' }).click();
  await expect(page.getByRole('combobox')).toBeVisible();
});

test('with reduced motion the story is a step at a time (UI-90)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?p=why');
  const title = page.getByRole('heading', { level: 1 });
  const next = page.getByRole('button', { name: 'Next' });
  await expect(title).toHaveText('You send a message');
  await next.click();
  await next.click();
  await expect(title).toHaveText('The message floods');
  await expect(page.locator('.count b')).toHaveText(/^\d{3}$/, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(title).toHaveText('A repeater repeats it');
});

test('opens Why regions over a plan, looks a place up, and goes back to the plan', async ({
  page,
}) => {
  await page.goto(`/#${LINK}`);
  await expect(page.getByText('Is this where it will stand?')).toBeVisible();
  await page.getByRole('link', { name: 'Why regions' }).click();
  await toText(page);
  await expect(page.getByRole('heading', { name: 'Why regions', level: 1 })).toBeVisible();
  expect(new URL(page.url()).search).toBe('?p=why');
  expect(new URL(page.url()).hash).toBe(`#${LINK}`);

  // The bars, from Norway's example (ZONE-14), and the limit from its settings.
  await expect(page.getByText('for a node in Bodø')).toBeVisible();
  const bars = await page.locator('.bars code').allInnerTexts();
  expect(bars).toEqual(['no-1804', 'no-18', 'no-nord', 'no', '(none)']);
  await expect(page.getByRole('heading', { name: '6 repeaters, then stop' })).toBeVisible();

  // The lookup leaves the plan as it is.
  await page.getByRole('combobox').fill('bodø');
  await page.getByRole('option').first().getByRole('button').click();
  await expect(page.getByRole('heading', { name: /The regions for Bodø/ })).toBeVisible();
  await expect(page.locator('pre.block')).toContainText('no-18 no-1804');

  await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
  await expect(page.getByText('Is this where it will stand?')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bergen');
  expect(new URL(page.url()).search).toBe('');
});

test('opens About at its address, with each country and the licences', async ({ page }) => {
  // The earlier site's contact page, which is part of it (UI-23).
  await page.goto('/?p=contact');
  await expect(page.getByRole('heading', { name: 'About MeshNO' })).toBeVisible();
  await page.goto('/?p=about');
  await expect(page.getByRole('heading', { name: 'About MeshNO' })).toBeVisible();
  await expect(
    page.getByText(/The only outside service is the map, from tiles\.versatiles\.org/),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /^Source code/ })).toHaveAttribute(
    'href',
    'https://github.com/meshno/meshno',
  );
  for (const country of ['Norway', 'Sweden', 'Denmark']) {
    await expect(page.getByRole('heading', { name: `MeshCore in ${country}` })).toBeVisible();
  }
  await expect(page.getByRole('row', { name: /12\+ 2\.0 0\.9 8/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Send us an email →' })).toHaveAttribute(
    'href',
    /^mailto:/,
  );
  await page.getByText('Licences of the code it is built with').click();
  await expect(page.getByText(/Copyright \(c\) 2021-2025 David Evans/)).toBeVisible();
  await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
  await expect(page.getByRole('button', { name: /Existing repeater/ })).toBeVisible();
});

test('Why regions runs the simulated mesh, logs its messages, and gives the view back (MAP-99, MAP-100)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the log is for a wide screen');
  // Drawn without a graphics card, the simulated time goes slower than the clock.
  test.slow();
  // The same messages each time: with regions, the third is to a small one. The last decimals still
  // vary, as the map makes the ids of its jobs from them.
  await page.addInitScript(() => {
    const { random } = Math;
    Math.random = () => 0.01 + random() * 1e-10;
  });
  await page.goto('/');
  const map = page.locator('.map');
  // Two decimals: what a move brings back is that near. Settled when it is the same 2 s on.
  const view = async (): Promise<string> =>
    ((await map.getAttribute('data-view')) ?? '')
      .split(' ')
      .map((one) => Number(one).toFixed(2))
      .join(' ');
  let before = '';
  await expect
    .poll(
      async () => {
        const last = before;
        before = await view();
        return before !== '0.00' && before === last;
      },
      { intervals: [2000], timeout: 20_000 },
    )
    .toBe(true);
  await page.getByRole('link', { name: 'Why regions' }).click();
  await toText(page);
  const log = page.getByRole('region', { name: 'Messages' });
  const rows = log.locator('tbody tr');
  const first = rows.last().getByRole('button');
  await expect(first).toBeVisible({ timeout: 30_000 });
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  // All of it in a pane, whose cross lets go as well.
  const pane = log.locator('xpath=following-sibling::section');
  await expect(pane).toContainText(/path:/i);
  await expect(rows.nth(1)).toBeVisible({ timeout: 60_000 });
  await pane.getByRole('button', { name: 'Close' }).click();
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await expect(pane).toHaveCount(0);
  await expect(log.locator('code')).toHaveCount(0);
  // How busy the air is, on the map and off it again; and at a repeater of a path.
  const air = log.getByRole('button', { name: /The air is busy|How busy the air is/ });
  await expect(air).toContainText(/busy .*\d+ %/, { timeout: 30_000 });
  await air.click();
  await expect(air).toHaveAttribute('aria-pressed', 'true');
  await air.click();
  await expect(air).toHaveAttribute('aria-pressed', 'false');
  // The other setup starts afresh, and sends to regions.
  await log.getByText('With regions').click();
  await expect(rows.locator('code').first()).toHaveText(/^(no|se|dk)/);
  // Pressed, its region is framed; let go, the whole mesh is again.
  const whole = await view();
  const smaller = rows.filter({ has: page.locator('code', { hasText: /\d{3}/ }) }).last();
  // One of three figures or more is small; a county may be as large as the view is.
  await smaller.getByRole('button').click({ timeout: 60_000 });
  await expect.poll(view, { timeout: 20_000 }).not.toBe(whole);
  await smaller.getByRole('button').click();
  await expect.poll(view, { timeout: 20_000 }).toBe(whole);
  await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
  await expect(log).toHaveCount(0);
  await expect.poll(view, { timeout: 20_000 }).toBe(before);
});

test('with reduced motion the simulated mesh stands still (MAP-61)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?p=why');
  await expect(page.locator('.map')).toHaveAttribute('data-view', /./);
  await toText(page);
  await page.waitForTimeout(3000);
  await expect(page.getByRole('region', { name: 'Messages' })).toHaveCount(0);
});

test('About widens the card and leaves the map where it is (MAP-64)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a wide screen only');
  await page.goto('/');
  const view = () => page.evaluate(() => document.querySelector<HTMLElement>('.map')?.dataset.view);
  await expect.poll(view).toBeTruthy();
  await page.waitForTimeout(2500);
  const before = await view();
  await page.getByRole('link', { name: 'About' }).click();
  await expect(page.getByRole('heading', { name: 'About', level: 1 })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await view()).toBe(before);
});

/** The card holds its content once it has settled: nothing of it cut off, its foot in the window. */
async function expectFits(page: import('@playwright/test').Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const main = document.querySelector('main');
          if (!main) return false;
          const box = main.getBoundingClientRect();
          const foot = main.querySelector('.foot')?.getBoundingClientRect();
          const isClipped = main.scrollHeight - main.clientHeight > 1;
          const isFootSeen =
            !foot || (foot.bottom <= box.bottom + 1 && foot.bottom <= innerHeight + 1);
          return !isClipped && isFootSeen;
        }),
      { timeout: 5_000 },
    )
    .toBe(true);
}

for (const [name, link] of [
  ['About', 'About'],
  ['Why regions', 'Why regions'],
] as const) {
  test(`after ${name} and back, the card holds its content (UI-15, UI-23)`, async ({ page }) => {
    // From the start, and from a step with a foot.
    await page.goto('/');
    await expectFits(page);
    await page.getByRole('link', { name: link }).click();
    // The story has its buttons at its end.
    if (link === 'Why regions') await page.getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
    await expectFits(page);

    await page.goto(`/#${LINK}`);
    await expect(page.getByText('Is this where it will stand?')).toBeVisible();
    await expectFits(page);
    await page.getByRole('link', { name: link }).click();
    // The story has its buttons at its end.
    if (link === 'Why regions') await page.getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
    await expect(page.getByText('Is this where it will stand?')).toBeVisible();
    await expectFits(page);
  });
}

test('Countries says what each has chosen, its own marked, and who agreed (UI-92)', async ({
  page,
}) => {
  await page.goto('/?p=about');
  await page.getByRole('link', { name: /What each country has chosen/ }).click();
  await expect(page.getByRole('heading', { name: 'Countries', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\?p=countries&country=[a-z]{2}$/);
  await page.getByRole('tab', { name: 'Settings' }).click();
  const row = (name: string) => page.locator('dl > div').filter({ hasText: name });
  await page.getByText('Denmark', { exact: true }).first().click();
  await expect(row('Hop limit for those')).toContainText('at most 15 hops');
  await expect(row('Hop limit for those').locator('.chip')).toHaveText('Denmark');
  await expect(row('Coding rate').locator('.chip')).toHaveCount(0);
  await page.getByText('Norway', { exact: true }).first().click();
  await expect(row('Hop limit for those')).toContainText('at most 6 hops');
  await expect(row('Hop limit for those').locator('.chip')).toHaveCount(0);
  await expect(row('Frequency')).toContainText('869.618 MHz');
  await page.getByRole('tab', { name: 'Settings' }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'About' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Where to ask' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'no.json' })).toHaveAttribute('href', /no.*\.json$/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'About MeshNO' })).toBeVisible();
});

test('Countries shows the regions of a level, and one with who carries it (UI-93, MAP-102, MAP-103)', async ({
  page,
}) => {
  await page.goto('/?p=countries');
  const view = () => page.evaluate(() => document.querySelector<HTMLElement>('.map')?.dataset.view);
  await page.getByText('Norway', { exact: true }).first().click();
  const levels = page.getByRole('group', { name: 'Kind of region' });
  await levels.getByRole('button', { name: 'kommune' }).click();
  const search = page.getByRole('searchbox', { name: 'Search 357 regions' });
  await search.fill('5001');
  await expect(page.locator('.row')).toHaveText(/Trondheim\s*no-5001/);
  await page.waitForTimeout(1500);
  const whole = await view();
  await page.locator('.row').click();
  await expect(page.getByRole('heading', { name: 'Trondheim' })).toBeFocused();
  await expect(page.getByText('So does one up to 5 km outside it')).toBeVisible();
  await expect.poll(view).not.toBe(whole);
  // Up to what it is within, and down to what that contains.
  await page.getByRole('button', { name: /Trøndelag/ }).click();
  await expect(levels.getByRole('button', { name: 'fylke' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: /Trondheim no-5001/ })).toBeVisible();
  await page.getByText('Denmark', { exact: true }).first().click();
  await expect(
    levels.getByRole('button', { name: 'postcode, as dk30', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
  await expect(page.getByRole('heading', { name: 'MeshNO', level: 1 })).toBeVisible();
});

test('Countries says what a repeater gets where the map is pressed, up to Europe (UI-93, MAP-104)', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Countries' }).click();
  await page.getByText('Norway', { exact: true }).first().click();
  await expect(page.getByText('Press the map, or search')).toBeVisible();
  await expect(page.locator('.levels')).toBeVisible();
  // By the search.
  await page.getByRole('combobox').fill('60.3775, 5.3866');
  await page.getByRole('option').getByRole('button').click();
  const place = page.locator('main h2').first();
  await expect(place).toHaveText('Bergen, Vestland, Norway');
  const rows = page.locator('.row');
  const codes = async (): Promise<string[]> => rows.locator('code').allInnerTexts();
  expect(await codes()).toEqual([
    'no-4601',
    'no-bergen',
    'no-46',
    'no-vest',
    'no',
    'europe, eu',
    'bgo',
  ]);
  const europe = rows.filter({ hasText: 'Europe' });
  await europe.click();
  await expect(europe).toHaveAttribute('aria-pressed', 'true');
  await europe.click();
  if (!isMobile) {
    await page.waitForTimeout(1500);
    const pin = (await page.locator('.target').boundingBox()) ?? { x: 0, y: 0 };
    const [x, y] = [pin.x + 17, pin.y + 17];
    const before = await place.innerText();
    // Over the border of the kommune, before it is let go.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 330, y + 20, { steps: 20 });
    await expect(place).not.toHaveText(before);
    await page.mouse.up();
    // And by a press, over the border to another country, which is then the one chosen.
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    await page.getByRole('button', { name: 'All regions of the country' }).click();
    await page.waitForTimeout(1500);
    await page.mouse.click(440 + (width - 440) * 0.6, height * 0.62);
    await expect(rows.filter({ hasText: 'Europe' })).toBeVisible();
  }
  const [name = ''] = (await place.innerText()).split(',');
  await page.getByRole('button', { name: 'New repeater here' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
  await expect(page.getByRole('button', { name: 'Yes, it stands here' })).toBeVisible();
});

test('Countries follows a place into another country, and compares them (UI-92, UI-93)', async ({
  page,
}) => {
  await page.goto('/?p=countries');
  await page.getByText('Norway', { exact: true }).first().click();
  await page.getByRole('combobox').fill('55.6050, 13.0038');
  await page.getByRole('option').getByRole('button').click();
  await expect(page.locator('main h2').first()).toHaveText('Malmö, Skåne, Sweden');
  await expect(page.getByRole('radio', { name: 'Sweden' })).toBeChecked();
  await expect(page.locator('main h2').first()).toHaveText('Malmö, Skåne, Sweden');
  // Another country chosen lets go of it.
  await page.getByText('Denmark', { exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'All regions of Denmark' })).toBeVisible();
  await page.getByText('Compare', { exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'Hop limit, messages without a region' });
  await expect(row).toContainText('at most 15 hops');
  await expect(page.getByText('Frequency')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show what is the same too' }).click();
  await expect(page.getByText('Frequency')).toBeVisible();
});

test('Countries is linked by country and tab (UI-92)', async ({ page }) => {
  await page.goto('/?p=countries&country=fi&tab=channels');
  await expect(page.getByRole('radio', { name: 'Finland' })).toBeChecked();
  await expect(page.getByRole('tab', { name: 'Channels' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // What is chosen is in the address, and opens the same again.
  await page.getByText('Denmark', { exact: true }).first().click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\?p=countries&country=dk&tab=settings$/);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Denmark' })).toBeChecked();
  await expect(page.getByRole('tab', { name: 'Settings' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // Another page has none of it, and Back finds it.
  await page.getByRole('link', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/\?p=about$/);
  await page.goBack();
  await expect(page).toHaveURL(/\?p=countries&country=dk&tab=settings$/);
  await expect(page.getByRole('radio', { name: 'Denmark' })).toBeChecked();
  await page.getByText('Compare', { exact: true }).click();
  await expect(page).toHaveURL(/\?p=countries&country=compare$/);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Compare' })).toBeChecked();
  await page
    .getByRole('button', { name: /Back to the configurator/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/$/);
  // One it does not know is as if left out.
  await page.goto('/?p=countries&country=nowhere&tab=none');
  await expect(page).toHaveURL(/\?p=countries&country=[a-z]{2}$/);
});

test('Countries tells no country of a place, and opens over a plan (UI-92, LINK-10)', async ({
  page,
}) => {
  const plan = '#link=1&task=repeater&at=60.39750,5.32450';
  await page.goto(`/${plan}`);
  await expect(page.getByRole('button', { name: 'Yes, it stands here' })).toBeVisible();
  await page.getByRole('link', { name: 'Countries' }).click();
  await expect(page.getByRole('radio', { name: 'Norway' })).toBeChecked();
  await page.getByRole('tab', { name: 'Names' }).click();
  await expect(page).toHaveURL(/\?p=countries&tab=names#link/);
  await page.goto('about:blank');
  await page.goto(`/?p=countries&country=se${plan}`);
  await expect(page.getByRole('radio', { name: 'Sweden' })).toBeChecked();
  await page
    .getByRole('button', { name: /Back to the configurator/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: 'Yes, it stands here' })).toBeVisible();
  // A pin over the border.
  await page.goto('about:blank');
  await page.goto('/?p=countries&country=no');
  await expect(page.getByRole('heading', { name: 'All regions of Norway' })).toBeVisible();
  await page.getByRole('combobox').fill('55.6050, 13.0038');
  await page.getByRole('option').getByRole('button').click();
  await expect(page.getByRole('radio', { name: 'Sweden' })).toBeChecked();
  await expect(page).toHaveURL(/\?p=countries$/);
});

test('Countries says how repeaters are named, and which channels there are (UI-94)', async ({
  page,
}) => {
  await page.goto('/?p=countries');
  await page.getByText('Denmark', { exact: true }).first().click();
  await page.getByRole('tab', { name: 'Names' }).click();
  await expect(page.locator('p.name')).toHaveText(/^DK_\d{4}_[\p{Lu} ]+$/u);
  await expect(page.getByText('The place is in capitals.')).toBeVisible();
  await page.getByText('Norway', { exact: true }).first().click();
  await expect(page.locator('p.name')).toHaveText(/^NO-\d{4} \S/);
  await page.getByRole('tab', { name: 'Channels' }).click();
  await expect(page.getByText('#norge', { exact: true })).toBeVisible();
  await page.getByText('One for each fylke').click();
  const row = page.locator('.row').filter({ hasText: '#rogaland' });
  await expect(row).toContainText('no-11');
  await expect(page.getByText('One more shares the channel of another region')).toBeVisible();
  await page.getByRole('button', { name: 'See the channels for a place' }).click();
  await expect(page.getByRole('combobox')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Companion/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
