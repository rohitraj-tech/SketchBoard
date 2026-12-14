import { test, expect } from '@playwright/test';

test('dashboard signs in, manages boards, and returns to the local canvas', async ({ page }) => {
  const boards: {
    id: string;
    title: string;
    ownerId: string;
    role: string;
    revision: number;
    updatedAt: string;
  }[] = [];
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      method = req.method();
    if (path === '/api/auth/me' || path === '/api/auth/refresh')
      return route.fulfill({ status: 401, json: { error: { message: 'Please sign in.' } } });
    if (path === '/api/auth/login')
      return route.fulfill({
        json: { user: { displayName: 'Rohit', email: 'rohit@example.test' } },
      });
    if (path === '/api/auth/logout') return route.fulfill({ json: { ok: true } });
    if (path === '/api/boards' && method === 'GET')
      return route.fulfill({ json: { items: boards, nextCursor: null } });
    if (path === '/api/boards' && method === 'POST') {
      boards.push({
        id: 'board1',
        title: req.postDataJSON().title,
        ownerId: 'owner',
        role: 'owner',
        revision: 0,
        updatedAt: new Date().toISOString(),
      });
      return route.fulfill({ status: 201, json: { id: 'board1' } });
    }
    if (path === '/api/boards/board1' && method === 'PATCH') {
      boards[0]!.title = req.postDataJSON().title;
      return route.fulfill({ json: { ok: true } });
    }
    if (path === '/api/boards/board1/share') return route.fulfill({ json: { ok: true } });
    if (path === '/api/boards/board1' && method === 'DELETE') {
      boards.length = 0;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ status: 404, json: { error: { message: 'Not found' } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Boards', exact: true }).click();
  await page.getByLabel('Email', { exact: true }).fill('rohit@example.test');
  await page.getByLabel('Password').fill('a-long-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Boards' })).toBeVisible();
  await page.getByLabel('New board name').fill('Ideas');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { name: 'Ideas' })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept('Roadmap'));
  await page.getByRole('button', { name: 'Rename' }).click();
  await expect(page.getByRole('heading', { name: 'Roadmap' })).toBeVisible();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByLabel('Collaborator email').fill('friend@example.test');
  await page.getByRole('button', { name: 'Share board' }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('No boards yet. Create one to get started.')).toBeVisible();
  await page.getByRole('button', { name: 'Open local canvas' }).click();
  await expect(page.getByRole('heading', { name: 'Launch blueprint' })).toBeVisible();
});
