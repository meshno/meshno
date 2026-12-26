// LabLand, the bench's country: the bench radio and power, power saving off, only with `?lab`
// (CTRY-32).
import { expect, test } from './site';

const AT = 'at=56.45000,3.50000';

test('LabLand gives the bench’s settings, nothing mocked', async ({ page }) => {
  await page.goto(`/?lab#link=1&task=repeater&${AT}`);
  await expect(page.getByText('Is this where it will stand?')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('LabLand');
  await page.getByRole('button', { name: 'Yes, it stands here' }).click();
  await page.getByRole('button', { name: 'Continue to regions' }).click();
  await page.getByRole('button', { name: 'Continue to send' }).click();
  await expect(page.getByRole('heading', { name: 'Send to the node' })).toBeVisible();
  const block = page.locator('pre');
  await expect(block).toContainText('set radio 869.475,62.5,8,8');
  // Power is not in the block: it is asked during the run, from what was read (USB-27).
  await expect(block).toContainText('powersaving off');
  await expect(block).not.toContainText('869.618');
  await expect(block).not.toContainText('powersaving on');
  await expect(block).toContainText('xl-s');
  // The address keeps `?lab`, so that a reload stays on the bench.
  expect(new URL(page.url()).search).toBe('?lab');
});

test('without ?lab there is no LabLand', { tag: '@core' }, async ({ page }) => {
  await page.goto(`/#link=1&task=repeater&${AT}`);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Is this where it will stand?')).toHaveCount(0);
});
