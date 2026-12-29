// Links: the plan in the address, opened, refused and converted (chapter 05, UI-21, UI-25, UI-26).
import { expect, test } from './site';

const LINK =
  'link=1&task=repeater&name=Skuteviken&floodMax=32&limit.no.kommune=10&at=60.39750_5.32450';
const hash = (page: { url: () => string }): string => new URL(page.url()).hash.slice(1);

test(
  'opens a link at its place, and the address follows the plan',
  { tag: '@core' },
  async ({ page }) => {
    await page.goto(`/#${LINK}`);
    await expect(page.getByText('Is this where it will stand?')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bergen');
    await expect(page.getByText(/The address of this page holds the place/)).toBeVisible();
    expect(hash(page)).toBe(LINK);

    await page.getByRole('button', { name: 'Yes, it stands here' }).click();
    await expect(page.getByLabel('Place, as people nearby call it')).toHaveValue('Skuteviken');
    await page.getByLabel('Place, as people nearby call it').fill('Nordnes');
    await expect.poll(() => hash(page)).toContain('name=Nordnes');

    expect(hash(page)).toContain('&step=name&');

    // Back to the place: its entry gets the present plan (UI-21).
    await page.goBack();
    await expect(page.getByText('Is this where it will stand?')).toBeVisible();
    expect(hash(page)).toContain('name=Nordnes');
    expect(hash(page)).not.toContain('step=');

    // The start holds nothing (LINK-14).
    await page.getByRole('button', { name: /start over/ }).click();
    await expect.poll(() => hash(page)).toBe('');
  },
);

test('opens a repeater’s link at its last screen, ready to be sent (UI-25)', async ({ page }) => {
  await page.goto(`/#${LINK}`);
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();
  await page.getByRole('button', { name: /^Continue/ }).click();
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect.poll(() => hash(page)).toContain('&step=send&');
  const link = page.url();
  await page.goto('about:blank');
  await page.goto(link);
  await expect(page.getByText('Commands for MeshCore').first()).toBeVisible();
  await expect(page.getByText(/^set name .*Skuteviken/)).toBeVisible();
  expect(page.url()).toBe(link);
});

test('opens a companion’s link at its channels, and a link without a place at the search', async ({
  page,
}) => {
  await page.goto('/#link=1&task=companion&channelRegions=out&at=60.39750,5.32450');
  await expect(page.getByRole('heading', { name: 'Channels for Bergen' })).toBeVisible();
  await page.goto('/#link=1&task=repeater');
  await page.reload();
  await expect(page.getByRole('combobox')).toBeVisible();
});

test('refuses a wrong link whole, naming its key, and keeps a plan open', async ({ page }) => {
  await page.goto('/#link=1&task=repeater&txPower=99&at=60.39750,5.32450');
  await expect(page.getByRole('alert')).toContainText('its txPower is not right');
  await expect(page.getByRole('button', { name: /Existing repeater/ })).toBeVisible();
  expect(hash(page)).toBe('');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);

  // A link followed while a plan is open: refused, the plan and its address stay (LINK-03).
  await page.goto(`/#${LINK}`);
  await page.reload();
  await expect(page.getByText('Is this where it will stand?')).toBeVisible();
  await page.evaluate(() => {
    location.hash = 'link=2&task=repeater';
  });
  await expect(page.getByRole('alert')).toContainText('newer version');
  await expect(page.getByText('Is this where it will stand?')).toBeVisible();
  await expect.poll(() => hash(page)).toBe(LINK);

  // A limit beyond the place's highest is refused once its country is loaded (LINK-01).
  await page.evaluate(() => {
    location.hash = 'link=1&task=repeater&limit.no.kommune=9999&at=60.39750,5.32450';
  });
  await expect(page.getByRole('alert')).toContainText('its limit.no.kommune is not right');
});

test('converts an earlier link, dropping its password', async ({ page }) => {
  await page.goto('/#@BS8mA4wC~c3~L1~U6~A0~Fauto~G4~X1~35~525~gx~nSkuteviken');
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('made into a new one');
  await expect(notice).toContainText('Left out: passwords.');
  await expect(notice).toContainText('still holds them');
  await expect(notice).toContainText('default region as it was');
  await expect(page.getByText('Is this where it will stand?')).toBeVisible();
  expect(hash(page)).toMatch(
    /^link=1&task=repeater&name=Skuteviken&codingRate=8&.*&at=60\.39750_5\.32450$/,
  );
  expect(hash(page)).not.toContain('gx');
});

test('refuses a preview’s link as one, and opens a link over a page at its task', async ({
  page,
}) => {
  await page.goto('/#at=60.39750,5.32450&n=x');
  await expect(page.getByRole('alert')).toContainText('preview');
  await page.goto(`/?p=about#${LINK}`);
  await expect(page.getByText('Is this where it will stand?')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'About MeshNO' })).toHaveCount(0);
  expect(new URL(page.url()).search).toBe('');
});

test('opens the companion’s task at the short addresses (UI-23)', async ({ page }) => {
  for (const path of ['/join/', '/visit/']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/#link=1&task=companion$/);
  }
});
