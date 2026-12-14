import { expect, test } from '@playwright/test';

test.use({ deviceScaleFactor: 2 });
test('paints all seed shapes at DPR 2 and commits only completed strokes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Application menu' }).click();
  await page.getByRole('button', { name: 'Load shape sample' }).click();
  const canvas = page.locator('canvas');
  const alpha = (x: number, y: number) =>
    canvas.evaluate(
      (el, point) => {
        const ctx = el.getContext('2d');
        if (!ctx) throw Error('Missing context');
        return ctx.getImageData(
          Math.floor(el.width / 2 + point.x * devicePixelRatio),
          Math.floor(el.height / 2 + point.y * devicePixelRatio),
          1,
          1,
        ).data[3];
      },
      { x, y },
    );
  for (const x of [-75, 0, 75]) await expect.poll(() => alpha(x, 0)).toBeGreaterThan(0);
  await expect.poll(() => alpha(46, -29)).toBe(0);
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
  const box = await canvas.boundingBox();
  if (!box) throw Error('Missing canvas');
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy + 50);
  await page.mouse.down();
  await page.mouse.move(cx + 50, cy + 90);
  await expect.poll(() => alpha(25, 70)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(() => alpha(25, 70)).toBe(0);
  await page.mouse.move(cx, cy + 50);
  await page.mouse.down();
  await page.mouse.move(cx + 50, cy + 90);
  await page.mouse.up();
  await expect.poll(() => alpha(25, 70)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => alpha(25, 70)).toBe(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(() => alpha(25, 70)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 700, height: 700 });
  await expect
    .poll(() =>
      canvas.evaluate(
        (el) => el.width === Math.round(el.getBoundingClientRect().width * devicePixelRatio),
      ),
    )
    .toBe(true);
  await expect.poll(() => alpha(25, 70)).toBeGreaterThan(0);
});
