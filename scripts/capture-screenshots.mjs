import { chromium } from '@playwright/test';
import process from 'node:process';

// Uses an isolated browser context and the actual running app, with no account or user data.
const browser = await chromium.launch({
  ...(process.env.SKETCHBOARD_BROWSER ? { channel: process.env.SKETCHBOARD_BROWSER } : {}),
});
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(process.env.SKETCHBOARD_SCREENSHOT_URL ?? 'http://127.0.0.1:4174', {
    waitUntil: 'networkidle',
  });
  await page.getByRole('button', { name: 'Application menu' }).click();
  await page.getByRole('button', { name: 'Load shape sample' }).click();
  await page.screenshot({ path: 'docs/assets/sketchboard-editor.png' });
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await page.screenshot({ path: 'docs/assets/sketchboard-dark.png' });
  await context.close();
} finally {
  await browser.close();
}
