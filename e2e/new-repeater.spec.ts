// A new repeater, from the start to the commands (chapter 11), and the budgets of what is loaded.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { Page } from '@playwright/test';
import { expect, test } from './site';

test(
  'finds a place, names it, shows its regions and gives the commands',
  { tag: ['@core', '@wide'] },
  async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /New repeater/ }).click();

    await page.getByRole('combobox').fill('bergen');
    await page.getByRole('option').first().getByRole('button').click();
    await expect(page.getByText('Is this where it will stand?')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bergen, Vestland, Norway' })).toBeVisible();

    await page.getByRole('button', { name: 'Yes, it stands here' }).click();
    await expect(page.getByRole('heading', { name: 'Name the repeater' })).toBeVisible();

    await page.getByRole('button', { name: 'Continue to regions' }).click();
    await expect(page.getByRole('heading', { name: 'Resulting regions it serves' })).toBeVisible();
    const askoy = page.getByRole('button', { name: /no-4627/ });
    await askoy.click();
    await expect(askoy).toHaveAttribute('aria-pressed', 'true');
    // A press in the map chooses nothing (MAP-31).
    // Near the top right, beside the card and away from the controls.
    await page.mouse.click((page.viewportSize()?.width ?? 0) - 60, 100);
    await expect(askoy).toHaveAttribute('aria-pressed', 'true');

    // Messages without a region: their hop limit is set here too (UI-44, SET-25).
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByLabel('Their hop limit').selectOption('3');
    await expect(page.getByText('≤ 3')).toBeVisible();

    await page.getByRole('button', { name: 'Continue to send' }).click();
    await expect(page.getByRole('heading', { name: 'Send to the node' })).toBeVisible();
    const shown = (await page.locator('pre').innerText()).split('\n').filter(Boolean);
    // Comments explain it, with the country's note on its regions, and are not commands (CMD-03).
    expect(shown).toContain('# regions: landsdel, fylke, kommune and city all scope down from no');
    const block = shown.filter((line) => !line.startsWith('#'));
    await expect(page.getByText(`${String(block.length)} commands`)).toBeVisible();
    expect(block).toContain('set name NO-5014 Skansemyren');
    expect(block).toContain('set flood.max.unscoped 3');
    expect(block).toContain(
      'region def europe eu|europe no no-vest|no no-46 no-4601|no-46 no-4627|no no-bergen|no bgo',
    );
    expect(block.slice(-4)).toEqual([
      'region default no',
      'region save',
      'powersaving on',
      'reboot',
    ]);

    // The browser's Back goes a step back (UI-21).
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Resulting regions it serves' })).toBeVisible();
  },
);

test('refuses a place outside the countries and a limit out of range', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /New repeater/ }).click();

  // UI-33: the supported countries are named.
  await page.getByRole('combobox').fill('51.5, -0.12');
  await page.getByRole('combobox').press('Enter');
  await expect(
    page.getByText('That is outside Norway, Sweden, Denmark and Finland.'),
  ).toBeVisible();

  await page.getByRole('combobox').fill('halden');
  await page.getByRole('option').first().getByRole('button').click();
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();
  await page.getByRole('button', { name: 'Continue to regions' }).click();
  const across = page.getByText(/across the border/).first();
  await expect(across).toBeVisible();

  await page.getByRole('button', { name: 'Limits' }).click();
  // In the middle of the window, as the screen shows it (UI-47).
  const box = await page.getByRole('dialog').boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  expect(Math.abs((box?.y ?? 0) * 2 + (box?.height ?? 0) - height)).toBeLessThan(2);
  const border = page.getByRole('spinbutton', { name: 'Neighbouring country' });
  // Said and not taken (Rule 5); the list follows as numbers change (UI-47).
  await border.fill('900');
  await expect(page.getByText('Give 0 to 300 km.', { exact: false })).toBeVisible();
  await expect(border).toHaveAttribute('aria-invalid', 'true');
  await border.fill('0');
  await expect(page.getByText('Give 0 to 300 km.', { exact: false })).toBeHidden();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText(/across the border/)).toHaveCount(0);
});

test('says a typed name is the user’s, and gives the suggestion back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /New repeater/ }).click();
  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('option').first().getByRole('button').click();
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();

  const part = page.getByLabel('Place, as people nearby call it');
  await part.fill('Utsikten');
  await expect(page.getByText('Typed by you. It stays if the pin moves.')).toBeVisible();
  await page.getByRole('button', { name: 'Use the suggestion: Skansemyren' }).click();
  await expect(part).toHaveValue('Skansemyren');
  await expect(page.getByText('Suggested from the place.', { exact: false })).toBeVisible();
});

test('shows the map’s credit, then folds it to its button after 5 s (MAP-06)', async ({ page }) => {
  await page.goto('/');
  const credit = page.locator('.maplibregl-ctrl-attrib');
  await expect(credit).toHaveClass(/maplibregl-compact-show/);
  await expect(credit).toContainText('OpenStreetMap');
  await expect(credit).not.toHaveClass(/maplibregl-compact-show/, { timeout: 7000 });
  // Still reachable.
  await credit.locator('summary').click();
  await expect(credit).toHaveClass(/maplibregl-compact-show/);
});

test('opens the fold for a new board on the first visit only (UI-40)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /New repeater/ }).click();
  const fold = page.locator('details', { hasText: 'Board just arrived?' });
  await expect(fold).toHaveAttribute('open');
  await expect(page.getByText('Screw on the antenna')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /New repeater/ }).click();
  await expect(fold).not.toHaveAttribute('open');
});

test(
  'is done by keyboard alone, panels before the map, the focus seen (UI-95)',
  { tag: '@wide' },
  async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Map' })).toBeAttached();
    const isBefore = await page.evaluate(() => {
      const [main, map] = [document.querySelector('main'), document.querySelector('.map')];
      return main && map ? (main.compareDocumentPosition(map) & 4) !== 0 : false;
    });
    expect(isBefore).toBe(true);
    /** Tab until the control is focused, as a user would, and say it was seen there. */
    const tabTo = async (name: string | RegExp): Promise<void> => {
      const target = page.getByRole('button', { name });
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab');
        if (await target.first().evaluate((one) => one === document.activeElement)) break;
      }
      await expect(target.first()).toBeFocused();
      const outline = await target.first().evaluate((one) => getComputedStyle(one).outlineStyle);
      expect(outline).not.toBe('none');
    };
    await tabTo(/New repeater/);
    await page.keyboard.press('Enter');
    await page.getByRole('combobox').focus();
    await page.keyboard.type('bergen');
    await expect(page.getByRole('option').first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Is this where it will stand?')).toBeVisible();
    await tabTo('Yes, it stands here');
    await page.keyboard.press('Enter');
    await tabTo('Continue to regions');
    await page.keyboard.press('Enter');
    await tabTo('Continue to send');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Send to the node' })).toBeVisible();
  },
);

test('cuts nothing off at 320 px, and scrolls sideways only in the commands (UI-98)', async ({
  page,
}) => {
  // 320 px wide is a 640 px window at 200 %.
  await page.setViewportSize({ width: 320, height: 640 });
  const isWhole = (): Promise<string[]> =>
    page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const cut = [...document.querySelectorAll('main *')].filter((one) => {
        if (one.closest('pre') || getComputedStyle(one).clipPath !== 'none') return false;
        const { left, right, width: wide } = one.getBoundingClientRect();
        return wide > 1 && (right > width + 1 || left < -1);
      });
      const sideways = document.documentElement.scrollWidth > width;
      return [...(sideways ? ['the page'] : []), ...cut.map((one) => one.outerHTML.slice(0, 80))];
    });
  await page.goto('/');
  expect(await isWhole()).toEqual([]);
  await page.getByRole('button', { name: /New repeater/ }).click();
  expect(await isWhole()).toEqual([]);
  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('option').first().getByRole('button').click();
  expect(await isWhole()).toEqual([]);
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();
  expect(await isWhole()).toEqual([]);
  await page.getByRole('button', { name: 'Continue to regions' }).click();
  await expect(page.getByRole('heading', { name: 'Resulting regions it serves' })).toBeVisible();
  expect(await isWhole()).toEqual([]);
  await page.getByRole('button', { name: 'Limits' }).click();
  expect(await isWhole()).toEqual([]);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Continue to send' }).click();
  await page.getByText('Advanced settings').click();
  expect(await isWhole()).toEqual([]);
  // Hop limits in words, from a list (UI-51).
  await expect(page.getByLabel('Hop limit, all floods').locator('option:checked')).toContainText(
    'no limit',
  );
  await expect(page.getByLabel('Hop limit, adverts').locator('option:checked')).toContainText(
    'at most 8 hops',
  );
});

test('switches task from any screen, as UI-20 says', { tag: '@wide' }, async ({ page }) => {
  // From an existing repeater's connect screen to a companion's search.
  await page.goto('/');
  await page.getByRole('button', { name: /Existing repeater/ }).click();
  await page.getByRole('button', { name: /^Companion/ }).click();
  await expect(page.getByRole('heading', { name: 'Using MeshCore here?' })).toBeVisible();
  // What is typed for one task is not another's.
  await page.getByRole('button', { name: /^New repeater/ }).click();
  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('button', { name: /^Companion/ }).click();
  await expect(page.getByRole('combobox')).toHaveValue('');
  // A place held goes with the companion to its channels, from the search too.
  await page.getByRole('button', { name: /^New repeater/ }).click();
  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('option').first().getByRole('button').click();
  await page.getByRole('button', { name: 'Search again' }).click();
  await page.getByRole('button', { name: /^Companion/ }).click();
  await expect(page.getByRole('heading', { name: /^Channels for / })).toBeVisible();
});

test('keeps the budgets of the README, compressed (MAP-80)', { tag: '@core' }, () => {
  const folder = 'dist/assets/';
  const names = readdirSync(folder);
  const kB = (...starts: string[]): number =>
    names
      .filter((name) => starts.some((start) => name.startsWith(start)))
      .reduce((sum, name) => sum + gzipSync(readFileSync(folder + name), { level: 9 }).length, 0) /
    1000;
  // The page's own script, as `index.html` loads it; the country index is fetched after it.
  const entry = /src="\.\/assets\/([^"]+\.js)"/.exec(readFileSync('dist/index.html', 'utf8'))?.[1];
  expect(entry).toBeDefined();
  expect(kB(entry ?? '')).toBeLessThanOrEqual(50);
  // The map's code, its worker and its style sheet; its style comes with the first view (MAP-81).
  expect(kB('map-', 'maplibre-gl-worker-')).toBeLessThanOrEqual(460);
  const site = names.reduce((sum, name) => sum + statSync(folder + name).size, 0);
  expect(site / 1e6).toBeLessThanOrEqual(10);
});

/** Through to the send step of a new repeater in Bergen. */
async function toSend(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /New repeater/ }).click();
  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('option').first().getByRole('button').click();
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();
  await page.getByRole('button', { name: 'Continue to regions' }).click();
  await page.getByRole('button', { name: 'Continue to send' }).click();
  await page.getByText('Advanced settings').click();
}

test('shows the path hash by its size and reach (UI-51)', async ({ page }) => {
  await toSend(page);
  for (const shown of ['1-byte · 63 hops', '2-byte · 32 hops', '3-byte · 21 hops']) {
    await expect(page.getByText(shown, { exact: false }).first()).toBeAttached();
  }
});

test('opens Why regions from the hop limit and Back returns to the send step (UI-23)', async ({
  page,
}) => {
  await toSend(page);
  await page.locator('main, body').getByRole('link', { name: 'Why regions' }).last().click();
  await expect(page.getByRole('heading', { name: 'Why regions', level: 1 })).toBeVisible();
  expect(new URL(page.url()).search).toBe('?p=why');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Send to the node' })).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  await expect(page.locator('pre')).toContainText('set name NO-');
});

test('makes the commands to copy for the MeshCore release chosen (CMD-09)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /New repeater/ }).click();
  await page.getByRole('combobox').fill('bergen');
  await page.getByRole('option').first().getByRole('button').click();
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();
  await page.getByText('From the pin', { exact: true }).click();
  await page.getByRole('button', { name: 'Continue to regions' }).click();
  await page.getByRole('button', { name: 'Continue to send' }).click();
  const block = page.locator('pre');
  await expect(page.getByRole('radio', { name: '1.19 or newer' })).toBeChecked();
  await expect(block).toContainText('set advert.loc prefs');
  await expect(block).not.toContainText('gps advert');
  await page.getByText('1.16 to 1.18', { exact: true }).click();
  await expect(block).toContainText('gps advert prefs');
  await expect(block).not.toContainText('advert.loc');
});
