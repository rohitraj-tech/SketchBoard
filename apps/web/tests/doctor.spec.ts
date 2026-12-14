import { expect, test } from '@playwright/test';

test('inspection is read-only, previews a suggestion, and applies an undoable correction', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Application menu' }).click();
  await page.getByRole('button', { name: 'Clear canvas' }).click();
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
  const canvas = page.getByLabel('Shape drawing surface'),
    box = await canvas.boundingBox();
  if (!box) throw Error('Canvas unavailable');
  async function draw(x: number) {
    await page.mouse.move(box!.x + x, box!.y + 90);
    await page.mouse.down();
    await page.mouse.move(box!.x + x + 100, box!.y + 170);
    await page.mouse.up();
  }
  await draw(100);
  await draw(150);
  const before = await canvas.evaluate((c) => c.toDataURL());
  await page.getByRole('button', { name: 'Inspect diagram' }).click();
  await expect(page.getByText(/substantial partial overlap/)).toBeVisible();
  await expect(page.getByLabel('Before preview')).toBeVisible();
  await expect(page.getByLabel('After preview')).toBeVisible();
  expect(await canvas.evaluate((c) => c.toDataURL())).toBe(before);
  await page.getByRole('button', { name: 'Apply correction' }).click();
  await expect(page.getByRole('alert')).toContainText('diagram changed');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => canvas.evaluate((c) => c.toDataURL())).toBe(before);
  await page.getByRole('button', { name: 'Inspect diagram' }).click();
  await expect(page.getByText(/substantial partial overlap/)).toBeVisible();
  await page.getByRole('button', { name: 'Ignore issue' }).click();
  await expect(page.getByText('No issues found with the selected rules.')).toBeVisible();
  await page.getByLabel('Semantic diagram mode').check();
  await page.getByRole('button', { name: 'Inspect again' }).click();
  await expect(page.getByText(/no bound connection/i).first()).toBeVisible();
});
