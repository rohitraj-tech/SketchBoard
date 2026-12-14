import { test, expect } from '@playwright/test';

test('all mark tools preview, commit and undo at 110% zoom; erasing is reversible', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  const canvas = page.locator('canvas');
  const box = await canvas.boundingBox();
  if (!box) throw Error('Missing drawing surface');
  const x = box.x + box.width * 0.45,
    y = box.y + box.height * 0.45;
  const painted = () =>
    canvas.evaluate((el) => {
      const ctx = el.getContext('2d');
      if (!ctx) throw Error('Missing context');
      const pixels = ctx.getImageData(0, 0, el.width, el.height).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) count++;
      return count;
    });
  for (const name of ['Rectangle', 'Ellipse', 'Diamond', 'Line', 'Arrow', 'Pencil', 'Text']) {
    await page.getByRole('button', { name, exact: true }).click();
    if (name === 'Text') await page.getByLabel('Text content').fill('Launch');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 50, y - 30, { steps: 4 });
    await expect.poll(painted).toBeGreaterThan(0);
    await page.mouse.up();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(painted).toBe(0);
  }
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
  await page.getByLabel('Fill color').fill('#2266aa');
  await page.getByLabel('Opacity').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 60);
  await page.mouse.up();
  const center = () =>
    canvas.evaluate(
      (el, p) => {
        const box = el.getBoundingClientRect();
        const ctx = el.getContext('2d')!;
        return Array.from(
          ctx.getImageData(
            ((p.x - box.left) * el.width) / box.width,
            ((p.y - box.top) * el.height) / box.height,
            1,
            1,
          ).data,
        );
      },
      { x: x + 30, y: y + 30 },
    );
  await expect.poll(center).toEqual([34, 102, 170, 252]);
  await page.getByRole('button', { name: 'Eraser', exact: true }).click();
  await page.getByLabel('Opacity').focus();
  await page.keyboard.press('End');
  await page.mouse.move(x, y + 30);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 30);
  await expect.poll(async () => (await center())[3]).toBe(0);
  await canvas.dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up();
  await expect.poll(async () => (await center())[3]).toBe(252);
  await page.mouse.move(x, y + 30);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 30);
  await page.mouse.up();
  await expect.poll(async () => (await center())[3]).toBe(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await center())[3]).toBe(252);
});
