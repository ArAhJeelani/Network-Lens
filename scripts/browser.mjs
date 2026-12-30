import { checkSessions } from './sessions.mjs';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
const outDir = 'node_modules/.lens-browser';
await build({
  configFile: false,
  plugins: [react()],
  logLevel: 'error',
  build: { outDir, rollupOptions: { input: 'tests/browser.html' } },
});
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-precise-memory-info'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e);
    console.error(e);
  });
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname;
    return /^\/(assets\/[\w.-]+|tests\/browser.html|icons\/icon-16.png)$/.test(path)
      ? route.fulfill({ path: resolve(outDir, '.' + path) })
      : route.abort();
  });
  await page.goto('http://localhost/tests/browser.html');
  console.log(browser.version());
  const button = (name) => page.getByRole('button', { name, exact: true });
  if (process.argv.includes('--storage')) {
    await checkSessions(page);
    if (!process.argv.includes('--check'))
      for (const n of [100, 1000, 10000, 50000])
        console.log(JSON.stringify(await page.evaluate((n) => window.storageBench(n), n)));
  } else {
    await page.evaluate(() => window.app());
    await page.locator('tbody tr').first().waitFor();
    await button('Analyze Session').click();
    await page.locator('summary').first().click();
    await button('Open in Waterfall').first().click();
    await button('Clear filters').click();
    await page.locator('button.meta').first().waitFor();
    await page.waitForTimeout(150);
    const canvas = page.locator('canvas');
    if (
      !(await canvas.evaluate((c) =>
        c
          .getContext('2d')
          .getImageData(0, 0, c.width, c.height)
          .data.some((x, i) => i % 4 === 0 && x === 106),
      ))
    )
      throw Error('No wait phase');
    const rect = await canvas.boundingBox();
    await page.mouse.move(rect.x + 10, rect.y + 42);
    await page.getByRole('tooltip').waitFor();
    await page.mouse.click(rect.x + 10, rect.y + 42);
    await button('View in Requests').click();
    await page.waitForSelector('tbody tr');
    if ((await page.locator('tbody tr').count()) !== 1) throw Error('Affected rows');
    await button('Waterfall').click();
    await button('Zoom in').click();
    await page.locator('.scroll').press('ArrowRight');
    await page.mouse.move(rect.x + 180, rect.y + 72);
    await page.mouse.down();
    await page.mouse.move(rect.x + 70, rect.y + 72, { steps: 5 });
    await page.mouse.up();
    await page.locator('.scroll').press('ArrowDown');
    await button('Close').click();
    await button('Filters').click();
    await page.getByRole('searchbox').fill('inventory');
    await page.waitForFunction(() => document.querySelectorAll('button.meta').length === 12);
    await button('Clear filters').click();
    await button('Filters').click();
    await button('Fit').click();
    await page.mouse.move(0, 0);
    for (const [width, height] of [
      [1280, 800],
      [420, 800],
      [1160, 460],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(200);
      await page.screenshot({ path: 'screenshots/waterfall-' + width + '.png' });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('button.meta').first().click();
    await page.locator('aside div button').first().click();
    await page.locator('details[open]').waitFor();
    await button('All findings').click();
    await button('Waterfall').click();
    await button('Clear').click();
    await page.locator('.waterEmpty').waitFor();
    console.log('Interactions passed', await page.evaluate(() => devicePixelRatio));
    if (!process.argv.includes('--check'))
      for (const n of [100, 1000, 10000, 50000])
        console.log(
          JSON.stringify(
            await page.evaluate(
              ([n, visual]) => window.benchmark(n, visual),
              [n, process.argv.includes('--visual')],
            ),
          ),
        );
  }
  if (errors.length) throw errors[0];
} finally {
  await browser.close();
}
