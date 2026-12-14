import { test, expect } from '@playwright/test';

test('resize and rotate from canvas handles, then undo the rotation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Application menu' }).click();
  await page.getByRole('button', { name: 'Load shape sample' }).click();
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw Error('Canvas unavailable');
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  const drag = async (x: number, y: number, ex: number, ey: number) => {
    await page.mouse.move(cx + x, cy + y);
    await page.mouse.down();
    await page.mouse.move(cx + ex, cy + ey);
    await page.mouse.up();
  };
  const click = (x: number, y: number) => page.mouse.click(cx + x, cy + y);
  await click(-75, 0);
  await drag(-105, -30, -165, -30);
  // Enlarged box spans [-165,-45] by [-30,30]. Rotate its top handle 90° about (-105,0).
  await drag(-105, -54, -51, 0);
  await page.keyboard.press('Escape');
  await click(-105, 50);
  await expect(page.getByRole('heading', { name: '1 selected' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.keyboard.press('Escape');
  await click(-105, 50);
  await expect(page.getByRole('heading', { name: '1 selected' })).toHaveCount(0);
  await click(-155, 0);
  await expect(page.getByRole('heading', { name: '1 selected' })).toBeVisible();
});

test('zoomed selection supports move, group editing, clipboard and undo', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Application menu' }).click();
  await page.getByRole('button', { name: 'Load shape sample' }).click();
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  const canvas = page.locator('canvas'),
    box = await canvas.boundingBox();
  if (!box) throw Error('Missing canvas');
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2,
    z = 1.1;
  const click = (x: number, y: number) => page.mouse.click(cx + x * z, cy + y * z);
  await click(-75, 0);
  await expect(page.getByRole('heading', { name: '1 selected' })).toBeVisible();
  await page.mouse.move(cx - 75 * z, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 75 * z, cy + 80 * z);
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await click(-75, 0);
  await expect(page.getByRole('heading', { name: '1 selected' })).toHaveCount(0);
  await click(-75, 80);
  await page.keyboard.down('Shift');
  await click(75, 0);
  await page.keyboard.up('Shift');
  await expect(page.getByRole('heading', { name: '2 selected' })).toBeVisible();
  await page.getByRole('button', { name: 'Group', exact: true }).click();
  await page.keyboard.press('Escape');
  await click(75, 0);
  await expect(page.getByRole('heading', { name: '2 selected' })).toBeVisible();
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.keyboard.press('Control+v');
  await expect(page.getByRole('heading', { name: '2 selected' })).toBeVisible();
  await page.getByRole('button', { name: 'Send to back', exact: true }).click();
  await page.getByRole('button', { name: 'Bring to front', exact: true }).click();
  await page.getByRole('button', { name: 'Ungroup', exact: true }).click();
  await page.keyboard.press('Escape');
  await click(107, 32);
  await expect(page.getByRole('heading', { name: '1 selected' })).toBeVisible();
  await page.keyboard.press('Delete');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await click(107, 32);
  await expect(page.getByRole('heading', { name: '1 selected' })).toBeVisible();
});
