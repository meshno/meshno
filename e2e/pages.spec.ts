// `Why regions` and `About`: cards over the map that keep the plan (UI-23, UI-90, UI-91).
import { readFileSync } from 'node:fs';
import { expect, test } from './site';

const LINK = 'link=1&task=repeater&name=Skuteviken&at=60.39750_5.32450';

test(
  'Why regions shows on the map what it says, and gives the view back (UI-90, MAP-99, MAP-100)',
  { tag: '@wide' },
  async ({ page, isMobile }) => {
    await page.goto('/');
    const view = () =>
      page.evaluate(() => document.querySelector<HTMLElement>('.map')?.dataset.view);
    await expect.poll(view).toBeTruthy();
    await page.waitForTimeout(2500);
    const before = await view();
    await page.getByRole('link', { name: 'Why regions' }).click();
    const bars = page.locator('.bars button');
    await expect(bars.first()).toBeEnabled({ timeout: 30_000 });
    // How many repeat it in the end.
    const count = async (): Promise<number> => {
      const said = page.locator('.count[aria-busy=false]', { hasText: /repeated it/ });
      await expect(said).toBeVisible({ timeout: 30_000 });
      return parseInt(await said.innerText(), 10);
    };
    if (isMobile) {
      // Raised to be read, the sheet goes down for the map.
      const height = async () => (await page.locator('main').boundingBox())?.height ?? 0;
      const low = await height();
      await page
        .getByRole('heading', { name: 'How far a message reaches' })
        .scrollIntoViewIfNeeded();
      await bars.first().click();
      await expect.poll(height).toBeLessThanOrEqual(low + 1);
      await expect(bars.first()).toBeInViewport();
    } else await bars.first().click();
    await expect(bars.first()).toHaveAttribute('aria-pressed', 'true');
    const near = await count();
    await bars.last().click();
    await expect(page.locator('.count[aria-busy=true]').first()).toBeAttached();
    expect(await count()).toBeGreaterThan(near * 10);
    await expect(page.getByText(/It has crossed the border into/)).toBeVisible();

    await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
    const rounded = (at?: string) => at?.split(' ').map((one) => Number(one).toFixed(2));
    await expect.poll(async () => rounded(await view())).toEqual(rounded(before));
  },
);

test('with reduced motion a demo is shown as it ends (MAP-61)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?p=why');
  const none = page.locator('.bars button').last();
  await expect(none).toBeEnabled({ timeout: 30_000 });
  const count = page.locator('.count[aria-busy=false] b').first();
  /** How many repeat it when a button is pressed. */
  const press = async (name: string): Promise<number> => {
    await page.getByRole('button', { name, exact: true }).click();
    return Number(await count.innerText());
  };
  await none.click();
  await expect(count).toHaveText(/^\d{3}$/, { timeout: 2000 });
  expect(await press('With the limit')).toBeLessThan(await press('Without it'));
  await page.getByRole('button', { name: 'With regions' }).click();
  await expect(page.getByText(/^It arrived\. /)).toBeVisible();
  await page.getByRole('button', { name: 'Without regions' }).click();
  await expect(page.getByText(/^It was lost: /)).toBeVisible();
  await expect(page.locator('.mesh-pin').filter({ hasText: 'Lost here' })).toHaveCount(1);
});

test(
  'opens Why regions over a plan, and goes back to the plan',
  { tag: '@wide' },
  async ({ page }) => {
    await page.goto(`/#${LINK}`);
    await expect(page.getByText('Is this where it will stand?')).toBeVisible();
    await page.getByRole('link', { name: 'Why regions' }).click();
    await expect(page.getByRole('heading', { name: 'Why regions', level: 1 })).toBeVisible();
    expect(new URL(page.url()).search).toBe('?p=why');
    expect(new URL(page.url()).hash).toBe(`#${LINK}`);

    // The bars, from Norway's example (ZONE-14), and the limit from its settings.
    await expect(page.getByText('A message from Trondheim, by the region')).toBeVisible();
    const bars = await page.locator('.bars code').allInnerTexts();
    expect(bars).toEqual(['no-5001', 'no-50', 'no-midt', 'no', '(none)']);
    await expect(page.getByRole('heading', { name: '6 hops, then stop' })).toBeVisible();

    await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
    await expect(page.getByText('Is this where it will stand?')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bergen');
    expect(new URL(page.url()).search).toBe('');
  },
);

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

test(
  'About widens the card and leaves the map where it is (MAP-64)',
  { tag: '@wide' },
  async ({ page, isMobile }) => {
    test.skip(isMobile, 'a wide screen only');
    await page.goto('/');
    const view = () =>
      page.evaluate(() => document.querySelector<HTMLElement>('.map')?.dataset.view);
    await expect.poll(view).toBeTruthy();
    await page.waitForTimeout(2500);
    const before = await view();
    await page.getByRole('link', { name: 'About' }).click();
    await expect(page.getByRole('heading', { name: 'About', level: 1 })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await view()).toBe(before);
  },
);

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
  test(
    `after ${name} and back, the card holds its content (UI-15, UI-23)`,
    { tag: '@wide' },
    async ({ page }) => {
      // From the start, and from a step with a foot.
      await page.goto('/');
      await expectFits(page);
      await page.getByRole('link', { name: link }).click();
      await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
      await expectFits(page);

      await page.goto(`/#${LINK}`);
      await expect(page.getByText('Is this where it will stand?')).toBeVisible();
      await expectFits(page);
      await page.getByRole('link', { name: link }).click();
      await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
      await expect(page.getByText('Is this where it will stand?')).toBeVisible();
      await expectFits(page);
    },
  );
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
  await expect(page.getByRole('link', { name: 'no.json', exact: true })).toHaveAttribute(
    'href',
    /no.*\.json$/,
  );
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'About MeshNO' })).toBeVisible();
});

test(
  'Countries shows the regions of a level, and one with who carries it (UI-93, MAP-102, MAP-103)',
  { tag: '@wide' },
  async ({ page }) => {
    await page.goto('/?p=countries');
    const view = () =>
      page.evaluate(() => document.querySelector<HTMLElement>('.map')?.dataset.view);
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
    await expect(page.getByText(/region in Norway \(fylke\)/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Trondheim no-5001/ })).toBeVisible();
    await page.getByText('Denmark', { exact: true }).first().click();
    await expect(
      levels.getByRole('button', { name: 'postcode, as dk30', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Back to the configurator' }).first().click();
    await expect(page.getByRole('heading', { name: 'MeshNO', level: 1 })).toBeVisible();
  },
);

test(
  'Countries says what a repeater gets where the map is pressed, up to Europe (UI-93, MAP-104)',
  { tag: '@wide' },
  async ({ page, isMobile }) => {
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
  },
);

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
  await expect(page).toHaveURL(/\?p=countries&tab=names$/);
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
  // One of its regions is, once pressed.
  const region = page.locator('.row').filter({ hasText: 'se-m' }).first();
  await region.click();
  await expect(page).toHaveURL(/\?p=countries&country=se&region=se-m[^&#]*$/);
  await region.click();
  await expect(page).toHaveURL(/\?p=countries$/);
});

test('a link to a region explains it, and starts a node in its middle (UI-101)', async ({
  page,
}) => {
  await page.goto('/?p=countries&country=no&region=no-oslo');
  const heading = page.getByRole('heading', { name: 'Oslo', exact: true });
  await expect(heading).toBeInViewport();
  await expect(page.getByText(/^A MeshCore region in Norway/)).toBeVisible();
  await expect(page).toHaveURL(/\?p=countries&country=no&region=no-oslo$/);

  // Another, and none.
  await page.getByRole('button', { name: '‹ All of them' }).click();
  await expect(page).toHaveURL(/\?p=countries&country=no&level=by$/);
  await page.getByRole('button', { name: 'fylke', exact: true }).click();
  await expect(page).toHaveURL(/&country=no&level=fylke$/);
  await page.reload();
  await page.getByRole('button', { name: /no-50$/ }).click();
  await expect(page).toHaveURL(/&country=no&region=no-50$/);

  await page.getByRole('button', { name: 'Companion here' }).click();
  await expect(page.getByRole('heading', { name: /^Channels for / })).toBeVisible();
  await expect(async () => {
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Trøndelag', exact: true })).toBeVisible({
      timeout: 1000,
    });
  }).toPass();
  await page.getByRole('button', { name: 'New repeater here' }).click();
  await expect(page.getByRole('button', { name: 'Yes, it stands here' })).toBeVisible();

  // One that is not there is as if left out.
  await page.goto('about:blank');
  await page.goto('/?p=countries&country=no&region=none');
  await expect(page.getByRole('heading', { name: 'All regions of Norway' })).toBeVisible();
  await expect(page).toHaveURL(/\?p=countries&country=no$/);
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

test(
  'Countries leads to GitHub, for its country and part (UI-99)',
  { tag: '@core' },
  async ({ page }) => {
    await page.goto('/?p=countries&country=fi&tab=channels');
    const link = (name: RegExp) => page.getByRole('link', { name });
    const report = new URL((await link(/Report it on GitHub/).getAttribute('href')) ?? '');
    expect(report.searchParams.get('template')).toBe('correction.yml');
    expect(report.searchParams.get('title')).toBe('Finland, Channels: ');
    expect(report.searchParams.get('country')).toBe('Finland');
    await expect(link(/Edit fi.json/)).toHaveAttribute(
      'href',
      /\/edit\/main\/countries\/fi\.json$/,
    );
    await expect(link(/what has changed/)).toHaveAttribute(
      'href',
      /\/commits\/main\/countries\/fi/,
    );
    await expect(link(/Correct it/)).toHaveAttribute(
      'href',
      'countries/editor.html?country=fi&tab=channels',
    );
    await expectFits(page);
  },
);

const sideways = (page: import('@playwright/test').Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const fileOf = (name: string): string => readFileSync(`countries/${name}`, 'utf8');
/** The editor, with the files beside it, but for what is changed in them. */
async function openEditor(
  page: import('@playwright/test').Page,
  search: string,
  changed: Record<string, string> = {},
): Promise<void> {
  for (const [name, body] of Object.entries(changed))
    await page.route(`**/countries/${name}`, (route) => route.fulfill({ body }));
  await page.goto(`/countries/editor.html${search}`);
  await expect(page.getByText('No problems')).toBeVisible();
}

test(
  'the editor takes the files beside it, and writes one as it was laid out (UI-99)',
  { tag: '@core' },
  async ({ page }) => {
    await openEditor(page, '?country=fi');
    const pick = page.getByRole('combobox', { name: 'Country' });
    await expect(pick).toHaveValue('fi');
    await expect(page.getByRole('button', { name: 'Propose' })).toBeDisabled();
    const ids = await pick
      .locator('option')
      .evaluateAll((all) => all.map((one) => one.getAttribute('value') ?? ''));
    expect(ids).not.toContain('xl');
    await page.getByText('More', { exact: true }).click();
    await expect(page.getByRole('button', { name: 'New country' })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'JSON' }).click();
    for (const id of ids) {
      await pick.selectOption(id);
      expect(await page.locator('pre').textContent()).toBe(fileOf(`${id}.json`));
    }
  },
);

test(
  'the editor proposes a change, with what it was, what it is and why (UI-99)',
  { tag: '@core' },
  async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openEditor(page, '?country=fi&tab=settings');
    const pasted = () => page.evaluate(() => navigator.clipboard.readText());
    // One that Finland leaves as it is for every country, and one it has chosen.
    await page.getByRole('button', { name: 'Choose Hop limit, adverts' }).click();
    const value = page.locator('#f-settings-floodMaxAdvert-value');
    await expect(value).toBeFocused();
    await value.fill('99');
    await expect(page.getByText('must be 64 or less').first()).toBeVisible();
    await value.fill('4');
    await page.locator('#f-settings-floodMaxAdvert-source').fill('https://meshcore.fi/');
    await page.locator('#f-settings-loopDetect-value').selectOption('strict');
    await expect(page.getByText('No problems')).toBeVisible();
    await page.getByRole('button', { name: 'Propose (2)' }).click();
    await expect(page.getByRole('row').filter({ hasText: 'Loop detection' })).toContainText(
      'strict',
    );
    await expect(page.getByRole('link', { name: 'Open fi.json on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/meshno/meshno/edit/main/countries/fi.json',
    );
    await page.getByLabel('Where does the change come from?').fill('Agreed at meshcore.fi');
    await page.getByRole('button', { name: 'Copy the description' }).click();
    await expect
      .poll(pasted)
      .toContain('| Settings › Loop detection › Value | moderate | strict |');
    expect(await pasted()).toContain('Agreed at meshcore.fi');

    // Put back, nothing of it is left in the file.
    await page.getByRole('button', { name: /Put back .*Hop limit, adverts/ }).click();
    await page.getByRole('button', { name: 'Copy the file' }).last().click();
    await expect
      .poll(pasted)
      .toBe(
        fileOf('fi.json').replace(
          '"loopDetect": {"value": "moderate"',
          '"loopDetect": {"value": "strict"',
        ),
      );
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  },
);

test('the editor keeps what was changed, over a file that has changed since (UI-99)', async ({
  page,
}) => {
  await openEditor(page, '?country=fi&tab=settings');
  const loop = page.locator('#f-settings-loopDetect-value');
  await loop.selectOption('strict');
  await page.locator('#f-settings-dutyCycle-value').fill('5');
  await page.reload();
  await expect(page.getByText('Your changes from last time are back: Finland.')).toBeVisible();
  await expect(loop).toHaveValue('strict');

  await page.unrouteAll();
  const newer = fileOf('fi.json').replace('"dutyCycle": {"value": 10', '"dutyCycle": {"value": 8');
  await openEditor(page, '?country=fi&tab=settings', { 'fi.json': newer });
  await expect(page.getByText(/left as it is there: Finland: settings › dutyCycle/)).toBeVisible();
  await expect(loop).toHaveValue('strict');
  await expect(page.locator('#f-settings-dutyCycle-value')).toHaveValue('8');
  await page.getByRole('button', { name: 'Propose (1)' }).click();
  await page.getByRole('button', { name: 'Put everything back' }).click();
  await expect(page.getByText('Nothing is changed yet')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No problems')).toBeVisible();
  await expect(page.getByText('Your changes from last time')).toHaveCount(0);
});

test('the editor finds a field, and offers what it can be (UI-99)', async ({ page }) => {
  await openEditor(page, '?country=fi&tab=names');
  await expect(page.getByText(/^Reads as: FI-‹postcode, or kunta› Kallio$/)).toBeVisible();
  const find = page.getByRole('searchbox', { name: 'Find a field' });
  await find.fill('hop limit adverts');
  await page.getByRole('button', { name: 'Settings › Hop limit, adverts' }).click();
  await expect(page.getByRole('button', { name: 'Choose Hop limit, adverts' })).toBeFocused();
  // By what it says too, in a list and another language.
  await find.fill('landskap');
  await page.locator('#found button').first().click();
  await expect(page.locator('#f-levels-0-label-sv')).toHaveValue('landskap');
  // A level and a distance are chosen by name, and a distance may be a number.
  await find.fill('across the border within');
  await page.locator('#found button').first().click();
  const km = page.locator('#f-abroad-km');
  await expect(km.locator('option:checked')).toHaveText('Abroad, 25 km');
  await km.selectOption('Another distance');
  await expect(km).toHaveValue('25');
  await km.fill('30');
  await page.locator('#f-place-level').selectOption('maakunta');
  await expect(page.getByText('No problems')).toBeVisible();
  await page.getByRole('button', { name: 'Propose (2)' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Within' })).toContainText('30');
});

test(
  'the editor draws what the file says, as it is changed (UI-99, UI-100)',
  { tag: '@core' },
  async ({ page }) => {
    await openEditor(page, '?country=fi&tab=regions');
    const map = page.locator('figure.map');
    await expect(map.locator('figcaption')).toHaveText(
      'Uusimaa is fi-18. Every repeater inside it carries it. So does one within 25 km (medium) of its edge, drawn around it.',
    );
    await expect(map.locator('.whole .tile')).toHaveCount(19);
    const reach = async () => Number(await map.locator('.halo').getAttribute('stroke-width'));
    const before = await reach();
    await page.getByRole('button', { name: 'Choose Medium' }).click();
    await page.locator('#f-distances-medium-value').fill('50');
    await expect.poll(async () => (await reach()) / before).toBeCloseTo(2, 2);
    await map.getByRole('button', { name: 'kunta', exact: true }).click();
    await map.getByRole('combobox', { name: 'Region on the map' }).selectOption('Espoo');
    await expect(map.locator('figcaption')).toContainText('Espoo is fi-049');

    await page.getByRole('button', { name: 'Channels', exact: true }).click();
    await page.locator('.nests').getByRole('button', { name: '#bot' }).click();
    await expect(page.locator('#f-channels-5-name')).toBeVisible();

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.locator('.radio')).toContainText('6 minutes of each hour');
    await expect(page.locator('.band')).not.toHaveClass(/out/);
    await page.locator('#f-settings-frequency-value').fill('869.64');
    await expect(page.locator('.radio')).toContainText('Part of it is outside the band.');

    await page.getByRole('combobox', { name: 'Country' }).selectOption('se');
    await page.getByRole('button', { name: 'Repeater names' }).click();
    await expect(page.locator('.pieces b')).toHaveText(['SE', '0180', '-', 'Skärholmen']);
    await expect(page.locator('.naming figcaption')).toContainText('18 of the 23 bytes');
  },
);

test('the editor says what is worth a look, and writes it all in an email (UI-99)', async ({
  page,
}) => {
  await openEditor(page, '?country=fi&tab=settings');
  await page.locator('#f-settings-loopDetect-value').selectOption('strict');
  const look = page.locator('.look');
  await expect(look).toContainText('do the source and the reason still hold?');
  await page.locator('#f-settings-frequency-value').fill('869,64');
  await expect(look).toContainText('part of the signal is outside the band');
  await page.getByRole('button', { name: /^Propose/ }).click();
  await page.getByLabel('Where does the change come from?').fill('The chat');
  const contact = /const CONTACT = '(.+?)'/.exec(fileOf('editor.html'))?.[1] ?? '';
  expect(readFileSync('src/text/pages.ts', 'utf8')).toContain(`mailto:${contact}'`);
  const link = page.getByRole('link', { name: 'Send it by email' });
  const mail = decodeURIComponent((await link.getAttribute('href')) ?? '');
  for (const part of [
    contact,
    'was: 869.618 MHz',
    'is: 869.64 MHz',
    'The chat',
    'outside the band',
  ])
    expect(mail).toContain(part);
});

test(
  'the editor refuses what cannot be, and says an order that changed (UI-99)',
  { tag: '@core' },
  async ({ page }) => {
    await openEditor(page, '?country=no&tab=names');
    const problems = page.locator('.problems');
    const template = page.locator('#f-naming-template');
    const was = await template.inputValue();
    await template.fill('NORGE-LANGT-PREFIKS-{kommune} {place}');
    await expect(problems).toContainText('leaves no room for a place in the 23 bytes');
    await page.getByText('More', { exact: true }).click();
    await expect(page.getByRole('button', { name: 'Copy the file' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await template.fill(was);

    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.locator('#f-radio-band-0').fill('870');
    await expect(problems).toContainText('must be more than where the band begins');
    await page.locator('#f-radio-band-0').fill('869.4');

    await page.getByRole('button', { name: 'Regions', exact: true }).click();
    await page.locator('[data-path="levels/0"] > summary').click();
    await expect(page.locator('#f-levels-0-id')).toHaveAttribute('readonly', '');
    await page.getByRole('button', { name: 'Choose Medium' }).click();
    await page.locator('#f-distances-medium-value').fill('abc');
    await expect(problems).toContainText('must be a number');
    await page.getByRole('button', { name: /Back to the usual: 25 km/ }).click();

    await page.getByRole('button', { name: 'Channels', exact: true }).click();
    await page.locator('[data-path="channels/7"] > summary').click();
    await page.getByRole('button', { name: /Move Channels › bot up/ }).click();
    await page.locator('[data-path="channels/0"] > summary').click();
    await page.getByRole('button', { name: 'Remove Channels › europe' }).click();
    await page.getByRole('button', { name: /^Propose/ }).click();
    await expect(page.getByRole('row').filter({ hasText: 'europe' })).toContainText(
      'and the others in another order',
    );
  },
);

test(
  'every part of every country opens in the editor (UI-99)',
  { tag: '@core' },
  async ({ page }) => {
    await openEditor(page, '?country=fi');
    const pick = page.getByRole('combobox', { name: 'Country' });
    for (const id of ['no', 'se', 'dk', 'fi']) {
      await pick.selectOption(id);
      for (const part of await page.locator('#parts button').all()) {
        await part.click();
        await expect(page.locator('.edit .card').first()).toBeVisible();
        await expect(page.getByText('not a known field')).toHaveCount(0);
        // Opening one changes nothing.
        await expect(page.getByRole('button', { name: 'Propose' })).toBeDisabled();
        expect(await sideways(page)).toBeLessThanOrEqual(0);
      }
    }
  },
);

test('the editor says when the files cannot be read (UI-99)', async ({ page }) => {
  await page.route('**/countries/index.json', (route) => route.abort());
  await page.goto('/countries/editor.html?country=fi');
  await expect(page.getByRole('alert')).toContainText('Reload the page to try again');
});
