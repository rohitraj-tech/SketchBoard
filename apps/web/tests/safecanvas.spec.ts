import { expect, test } from '@playwright/test';
test('quota pressure warns before failure and offers recovery after an injected quota error', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator.storage, 'estimate', {
      value: async () => ({ usage: 90, quota: 100 }),
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'SafeCanvas: Saved' }).click();
  await expect(page.getByRole('alert')).toContainText('80%');
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args: Parameters<typeof original>) {
      if (args[1] === 'readwrite') {
        IDBDatabase.prototype.transaction = original;
        throw new DOMException('Injected quota fault', 'QuotaExceededError');
      }
      return original.apply(this, args);
    };
  });
  await page.getByLabel('Checkpoint name').fill('Quota probe');
  await page.getByRole('button', { name: 'Create checkpoint' }).click();
  await expect(page.getByRole('dialog')).toContainText('Storage quota exceeded');
  await page.getByRole('button', { name: 'Retry save' }).click();
  await expect(page.getByRole('dialog').getByText('Saved', { exact: true })).toBeVisible();
});
const scenarios = [
  'fresh database',
  'field reload',
  'shape reload',
  'rapid saves',
  'undo reload',
  'redo reload',
  'named checkpoint',
  'invalid checkpoint',
  'read-only preview',
  'restore old revision',
  'restore identical revision',
  'pre-restore checkpoint',
  'clear checkpoint',
  'eraser checkpoint',
  'JSON import',
  'archive import',
  'automatic retention',
  'checkpoint retention',
  'protected head',
  'transaction abort',
  'failed clear rollback',
  'transient failure retry',
  'stale tab conflict',
  'save indication',
  'corrupt pointer',
  'corrupt head data',
  'offline commit',
  'malformed import',
  'unsupported version',
  'invalid archive member',
];
for (const name of scenarios)
  test('recovery: ' + name, async ({ page, context }) => {
    await page.goto('/');
    const harness = '/tests/recoveryHarness.ts';
    await page.evaluate(async (path) => {
      await import(path);
    }, harness);
    if (name === 'offline commit') await context.setOffline(true);
    await page.evaluate(async ({ name, harness }) => (await import(harness)).scenario(name), {
      name,
      harness,
    });
  });
test('500-element save and revision restore latency', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  const result = await page.evaluate(
    async (path) => (await import(path)).benchmark(),
    '/tests/recoveryHarness.ts',
  );
  console.log('SafeCanvas local p95 (ms)', JSON.stringify(result));
  expect(result.samples).toBe(30);
  expect(result.save).toBeLessThan(1000);
  expect(result.restore).toBeLessThan(2000);
});
test('offline production reload, checkpoint preview, non-destructive restore and image downloads', async ({
  page,
  context,
}) => {
  await page.goto('http://127.0.0.1:4175');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((ok) =>
        navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }),
      );
  });
  const safe = page.getByRole('button', { name: 'SafeCanvas: Saved' });
  await safe.click();
  await page.getByLabel('Checkpoint name').fill('Original');
  await page.getByRole('button', { name: 'Create checkpoint' }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Application menu' }).click();
  await page.getByRole('button', { name: 'Load shape sample' }).click();
  await expect(page.getByRole('heading', { name: 'Launch blueprint' })).toHaveCount(0);
  await context.setOffline(true);
  page.on('requestfailed', (request) =>
    console.log('Offline request failed', request.url(), request.failure()?.errorText),
  );
  page.on('pageerror', (error) => console.error('Offline workspace error', error.message));
  await page.reload();
  await safe.click();
  const list = page.getByLabel('Revision preview');
  const id = await list.locator('option').filter({ hasText: 'Original' }).getAttribute('value');
  await list.selectOption(id!);
  await expect(page.getByAltText(/Preview of revision/)).toBeVisible();
  await page.getByRole('button', { name: 'Restore as new revision' }).click();
  for (const label of ['Export PNG', 'Export SVG', 'Export JSON', 'Portable backup']) {
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: label }).click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
  }
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Launch blueprint' })).toBeVisible();
});
