// Makes the start's picture, `src/ui/start-light.jpg` and `start-dark.jpg` (UI-20): our own map at
// Lillehammer, inland so that the logo stands on land, with its kommune lit and the pin, as the
// site draws it. Asks the tile host for tiles.
// To run, after `npm run build`, from the project's folder: node tools/start-picture.ts
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const URL = 'http://127.0.0.1:4175';
/** Twice the card's picture, for sharp screens. */
const SIZE = { width: 912, height: 300 };
const PLACE = 'lillehammer';

const server = spawn(
  'npx',
  ['vite', 'preview', '--host', '127.0.0.1', '--port', '4175', '--strictPort'],
  {
    stdio: 'ignore',
  },
);
const browser = await chromium.launch();
try {
  await until(async () => (await fetch(URL)).ok);
  for (const theme of ['light', 'dark'] as const) {
    const page = await browser.newPage({
      // As short as the picture, so that the map frames what is lit inside it.
      viewport: { width: 1400, height: SIZE.height + 60 },
      colorScheme: theme,
    });
    await page.goto(URL);
    await page.getByRole('button', { name: /New repeater/ }).click();
    await page.getByRole('combobox').fill(PLACE);
    await page.getByRole('option').first().getByRole('button').click();
    await page.getByRole('button', { name: 'Yes, it stands here' }).click();
    await page.getByRole('button', { name: 'Continue to regions' }).click();
    await page.getByRole('button', { name: /kommune, inside/ }).click();
    // Only the map, framed on what is lit.
    await page.addStyleTag({
      content: 'main, .maplibregl-control-container, .zoom { display: none !important; }',
    });
    await page.waitForTimeout(6000);
    // The map frames it beside the card, which is 540 px with its margin.
    const box = { x: 970 - SIZE.width / 2, y: 30, ...SIZE };
    await page.screenshot({ path: `src/ui/start-${theme}.jpg`, clip: box, quality: 78 });
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}

async function until(isThere: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 40; i++) {
    try {
      if (await isThere()) return;
    } catch {
      // Not yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`no site at ${URL}`);
}
