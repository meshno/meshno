// What every browser test shares: the site on its own, without the tile host, and no error unseen.
import { expect, test as base } from '@playwright/test';

export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        // The tiles that are not fetched, below.
        const isTile = message.text().startsWith('Failed to load resource');
        if (message.type() === 'error' && !isTile) errors.push(message.text());
      });
      await page.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (route) => route.abort());
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
