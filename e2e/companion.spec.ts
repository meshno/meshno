// A companion: its channels, with their codes and links (chapter 09, UI-60 to UI-63).
import { expect, test } from './site';

const BERGEN = '1ca824b46cd39bf4059f2fdf2f2b51fd';
const LINK = `meshcore://channel/add?name=%23bergen&secret=${BERGEN}`;

test(
  'finds the place and gives its channels, with or without regions',
  { tag: '@wide' },
  async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Companion/ }).click();
    await expect(page.getByRole('heading', { name: 'Using MeshCore here?' })).toBeVisible();

    await page.getByRole('combobox').fill('bergen');
    await page.getByRole('option').first().getByRole('button').click();
    await expect(page.getByRole('heading', { name: 'Channels for Bergen' })).toBeVisible();
    await expect(page.getByText(/radio settings EU\/UK \(Narrow\)/)).toBeVisible();

    // CHAN-05, CHAN-09.
    const names = await page.locator('.list .name').allInnerTexts();
    expect(names).toEqual([
      '#europe',
      '#norge',
      '#vestlandet',
      '#vestland',
      '#bergen',
      '#test',
      '#bot',
      '#askoy',
    ]);
    await expect(page.getByText('City area, you are in it')).toBeVisible();
    await expect(page.getByText(/neighbour, 4 km away/)).toBeVisible();
    const bergen = page.locator('.list li').nth(4);
    await expect(bergen.getByRole('link', { name: 'Open #bergen in app' })).toHaveAttribute(
      'href',
      `${LINK}&region_scope=no-bergen`,
    );

    // The dialog: the area, the code, the secret (UI-63, CHAN-47).
    await bergen.getByRole('button', { name: 'Map of #bergen' }).click();
    const dialog = page.getByRole('dialog', { name: '#bergen' });
    // The map's notice is not drawn over by the dialog, half hidden (UI-63).
    await expect
      .poll(() =>
        page.getByText(/background did not come/).evaluate((element) => {
          return getComputedStyle(element.closest('.top') ?? element).opacity;
        }),
      )
      .toBe('0');
    // UI-27: its name has the focus, not its first control.
    await expect(dialog.getByRole('heading', { name: '#bergen' })).toBeFocused();
    await expect(dialog.getByText(BERGEN)).toBeVisible();
    await expect(dialog.getByText('scoped to no-bergen')).toBeVisible();
    await expect(dialog.locator('.area path.shape')).toHaveAttribute('d', /^M/);
    // Leaving regions out is the same channel with the same key (CHAN-43).
    // Measured once a phone's sheet has risen.
    await dialog.evaluate((element) =>
      Promise.all(element.getAnimations().map((one) => one.finished)),
    );
    const before = await dialog.boundingBox();
    await dialog.getByText('Skip scope').click();
    // It keeps its shape: what the pointer is on does not move (round 3 of the review).
    expect(await dialog.boundingBox()).toEqual(before);
    await expect(dialog.getByRole('link', { name: 'Open in app' })).toHaveAttribute('href', LINK);
    // Without its region there is no area to show.
    await expect(dialog.locator('.area svg')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    await expect(bergen.getByRole('link', { name: 'Open #bergen in app' })).toHaveAttribute(
      'href',
      LINK,
    );

    // CHAN-48, UI-64: it informs in a dialog, names the country's default region, and offers to
    // go without regions.
    await page.getByRole('radio', { name: 'Include' }).check({ force: true });
    await page.getByRole('button', { name: /View this first/ }).click();
    const explain = page.getByRole('dialog', { name: 'Before setting up companion regions' });
    await expect(explain).toBeVisible();
    await expect(explain.getByRole('heading')).toBeFocused();
    await expect(explain.getByRole('button', { name: /Make no the default region/ })).toBeVisible();
    await expect(explain.getByRole('img', { name: /MeshCore app/ })).toBeVisible();
    await explain.getByRole('button', { name: 'Pause' }).click();
    // A step plays again until the user moves on; the next, or one pressed, plays from its start.
    await explain.getByRole('button', { name: 'Next step' }).click();
    await expect(explain.getByRole('button', { name: /Check for regions/ })).toHaveAttribute(
      'aria-current',
      'step',
    );
    await explain.getByRole('button', { name: /Add the channels/ }).click();
    await expect(explain.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect(explain.getByText(/#vestlandet carries no-vest/)).toBeVisible();
    // The last step names where to ask for help in the country (CTRY-08).
    await explain.getByRole('button', { name: /Go back a step at a time/ }).click();
    await expect(explain.getByText('Still stuck? Ask the community in Norway:')).toBeVisible();
    await expect(explain.getByRole('link', { name: /Discord/ })).toHaveAttribute(
      'href',
      'https://discord.gg/yKq3z8vMJk',
    );
    await explain.getByRole('button', { name: 'Use without regions' }).click();
    await expect(explain).toBeHidden();
    await expect(page.getByRole('radio', { name: 'Skip' })).toBeChecked();
    // It goes away; the focus goes back to what opened it.
    await expect(page.getByRole('button', { name: /View this first/ })).toBeFocused();
  },
);

test('closes the dialog by a press outside, and describes channels across a border', async ({
  page,
}) => {
  // Off https a browser has no `crypto.subtle`: the keys need none.
  await page.addInitScript(() => {
    Object.defineProperty(crypto, 'subtle', { value: undefined });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Companion/ }).click();
  await page.getByRole('combobox').fill('55.605, 13.0038');
  await page.getByRole('combobox').press('Enter');
  await expect(page.getByRole('heading', { name: /^Channels for / })).toBeVisible();

  // CHAN-07, CHAN-09: in the other country's words, with its distance.
  const kbh = page.locator('.list li').filter({ hasText: '#dk-kbh' });
  await expect(kbh).toContainText(/København, across the border, neighbour, \d+ km away/);
  await expect(kbh.getByRole('link', { name: 'Open #dk-kbh in app' })).toHaveAttribute(
    'href',
    /secret=[0-9a-f]{32}&region_scope=dk-kbh$/,
  );

  await kbh.getByRole('button', { name: 'Map of #dk-kbh' }).click();
  const dialog = page.getByRole('dialog', { name: '#dk-kbh' });
  await expect(dialog).toBeVisible();
  // UI-09: a press outside closes it.
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
});
