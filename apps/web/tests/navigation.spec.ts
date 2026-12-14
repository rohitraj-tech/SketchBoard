import { expect, test } from '@playwright/test';
test('alignment guide previews a snapped move and one undo restores the original pixels', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Application menu' }).click();
  await page.getByRole('button', { name: 'Load shape sample' }).click();
  await page.getByRole('switch', { name: 'Snap and align' }).click();
  const canvas = page.locator('canvas'),
    box = await canvas.boundingBox();
  if (!box) throw Error('Missing canvas');
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  const ink = (x: number, y: number) =>
    canvas.evaluate(
      (el, p) => {
        const ctx = el.getContext('2d');
        if (!ctx) throw Error('Missing canvas context');
        return ctx.getImageData(
          el.width / 2 + p.x * devicePixelRatio,
          el.height / 2 + p.y * devicePixelRatio,
          1,
          1,
        ).data[3];
      },
      { x, y },
    );
  await page.mouse.move(cx - 75, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 63, cy + 4, { steps: 6 });
  // One of the aligned horizontal edges/centers extends past all sample shapes.
  await expect
    .poll(async () =>
      Math.max(...(await Promise.all([-30, 0, 30].map((y) => ink(130, y) as Promise<number>)))),
    )
    .toBeGreaterThan(0);
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await expect.poll(() => ink(-100, 12)).toBe(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => ink(-100, 12)).toBeGreaterThan(0);
});
test('navigation preserves redo and keyboard shortcuts respect text editing', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Product strategy' }).click();
  const label = page.getByLabel('Label', { exact: true });
  await label.fill('Planning');
  await label.press('End');
  await label.press('h');
  await label.press('f');
  await label.press('0');
  await expect(label).toHaveValue('Planninghf0');
  await expect(page.getByRole('button', { name: 'Hand', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await label.blur();
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeEnabled();
  await page.keyboard.press('h');
  const node = page.locator('.hub'),
    before = await node.boundingBox();
  const canvas = page.locator('canvas'),
    box = await canvas.boundingBox();
  if (!before || !box) throw Error('Missing editor geometry');
  const x = box.x + 100,
    y = box.y + 85;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50, y + 30, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await node.boundingBox())!.x - before.x)).toBe(50);
  await page.mouse.wheel(0, -120);
  await expect(page.getByRole('button', { name: 'Reset zoom' })).not.toHaveText('100%');
  await page.keyboard.press('f');
  await expect(node).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('0');
  await expect(page.getByRole('button', { name: 'Reset zoom' })).toHaveText('100%');
  await expect.poll(async () => Math.round((await node.boundingBox())!.x - before.x)).toBe(0);
  await page.keyboard.press('Control+Shift+z');
  await expect(node).toHaveText('Planninghf0');
});
