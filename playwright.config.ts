// The browser tests, on the built site: as a phone, and those that differ on a wide screen, tagged
// `@wide`, as a desktop too. `npm run check` runs those tagged `@core`, a minute at most; the others are
// run by hand when what they are about is changed: `npx playwright test e2e/sheet.spec.ts`. The map's tiles are not fetched (e2e/site.ts), so no network is needed.
import { defineConfig, devices } from '@playwright/test';

const URL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  fullyParallel: true,
  reporter: 'list',
  // GitHub's machines are slow, and have few cores.
  ...(process.env.CI && { workers: '100%', retries: 1 }),
  // The map is drawn without a graphics card, which is slow, and on GitHub's machines slower still.
  timeout: process.env.CI ? 180_000 : 60_000,
  expect: { timeout: 10_000 },
  use: { baseURL: URL, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'desktop',
      grep: /@wide/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } },
    },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
  webServer: {
    command: 'vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: URL,
    reuseExistingServer: false,
  },
});
