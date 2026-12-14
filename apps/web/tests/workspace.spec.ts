import { expect, test } from '@playwright/test';

test('workspace loading and error recovery', async ({ page }) => {
  // Hold only the lazy module so the real shell can render its loading state first.
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/src/Workspace.tsx*', async (route) => {
    await pending;
    await route.abort();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  try {
    await expect(page.getByRole('status')).toHaveText('Opening workspace…');
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toContainText('Workspace could not open');
  await page.unroute('**/src/Workspace.tsx*');
  await page.getByRole('button', { name: 'Reload workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Launch blueprint' })).toBeVisible();
});

test('properties, theme, session history and keyboard dialog', async ({ page }) => {
  await page.goto('/');
  const grid = page.getByRole('switch', { name: 'Dot grid' });
  await grid.click();
  await expect(grid).not.toBeChecked();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(grid).toBeChecked();
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.locator('main')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Product strategy' }).click();
  await page.getByLabel('Label', { exact: true }).fill('Roadmap');
  await expect(page.getByRole('button', { name: 'Roadmap' })).toBeVisible();
  const shortcuts = page.getByRole('button', { name: 'Keyboard shortcuts' });
  await shortcuts.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shortcuts).toBeFocused();
  await page.getByRole('button', { name: 'Application menu' }).click();
  await page.getByRole('button', { name: 'Clear canvas' }).click();
  await expect(page.getByText('Empty canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Load starter map' }).click();
  await expect(page.getByRole('button', { name: 'Roadmap' })).toBeVisible();
});

for (const width of [320, 768, 1440]) {
  test('canvas controls fit at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    for (const name of [
      'Application menu',
      'Zoom in',
      'Keyboard shortcuts',
      'Discover Research & insights',
    ]) {
      const control = page.getByRole('button', { name, exact: true });
      await expect(control).toBeInViewport({ ratio: 1 });
      await control.click({ trial: true });
    }
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Reset zoom' })).toHaveText('110%');
    await expect(page.getByRole('button', { name: 'Rectangle (unavailable)' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Share' })).toBeDisabled();
  });
}
