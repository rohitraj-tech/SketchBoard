import { test, expect } from '@playwright/test';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createServer, type Server } from 'node:http';
import type { Server as SocketServer } from 'socket.io';
import { io as connectSocket } from 'socket.io-client';

let mongo: MongoMemoryReplSet, http: Server, io: SocketServer, closeDb: () => Promise<void>;
test.beforeAll(async () => {
  process.env.FRONTEND_ORIGIN = 'http://127.0.0.1:4174';
  const [{ createApp }, { connectDatabase, disconnectDatabase }, { attachRealtime }, models] =
    await Promise.all([
      import('../../server/src/app.js'),
      import('../../server/src/config/database.js'),
      import('../../server/src/realtime/socket.js'),
      import('../../server/src/models/index.js'),
    ]);
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(mongo.getUri());
  closeDb = disconnectDatabase;
  await Promise.all(
    [
      models.User,
      models.Board,
      models.Membership,
      models.AuthSession,
      models.AcceptedOperation,
    ].map((m) => m.createIndexes()),
  );
  http = createServer(createApp());
  io = attachRealtime(http);
  await new Promise<void>((resolve) => http.listen(3001, '127.0.0.1', resolve));
}, 120000);
test.afterAll(async () => {
  if (io) await new Promise<void>((resolve) => io.close(() => resolve()));
  if (closeDb) await closeDb();
  if (mongo) await mongo.stop();
});
test('two independent browsers see committed edits and reconnect after offline drawing', async ({
  browser,
}) => {
  test.setTimeout(60000);
  const one = await browser.newContext(),
    two = await browser.newContext();
  try {
    const p1 = await one.newPage(),
      p2 = await two.newPage();
    await Promise.all([p1.goto('/'), p2.goto('/')]);
    async function post(page: typeof p1, path: string, body: unknown) {
      return page.evaluate(
        async ({ path, body }) => {
          const r = await fetch('/api' + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          return { status: r.status, data: await r.json() };
        },
        { path, body },
      );
    }
    expect(
      (
        await post(p1, '/auth/register', {
          email: 'alice@collab.test',
          password: 'test-password-123',
          displayName: 'Alice',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await post(p2, '/auth/register', {
          email: 'bob@collab.test',
          password: 'test-password-123',
          displayName: 'Bob',
        })
      ).status,
    ).toBe(201);
    const created = await post(p1, '/boards', { title: 'Shared' });
    expect(created.status).toBe(201);
    expect(
      (
        await post(p1, '/boards/' + created.data.id + '/share', {
          email: 'bob@collab.test',
          role: 'editor',
        })
      ).status,
    ).toBe(200);
    for (const p of [p1, p2]) {
      await p.getByRole('button', { name: 'Boards', exact: true }).click();
      await p.getByRole('button', { name: 'Open board' }).click();
      await expect(p.getByRole('status')).toContainText('Connected');
    }
    await expect(p1.getByText('Participants: Alice, Bob')).toBeVisible();
    const pointerArea = await p1.locator('canvas').boundingBox();
    if (!pointerArea) throw Error('Missing canvas');
    await p1.mouse.move(pointerArea.x + 40, pointerArea.y + 40);
    await expect(p2.locator('.cursors').getByText('▲ Alice')).toBeVisible();
    const secondArea = await p2.locator('canvas').boundingBox();
    if (!secondArea) throw Error('Missing second canvas');
    await p2.mouse.move(secondArea.x + 80, secondArea.y + 80);
    await expect(p1.locator('.cursors').getByText('▲ Bob')).toBeVisible();
    await two.setOffline(true);
    await expect(p1.getByText('Participants: Alice', { exact: true })).toBeVisible();
    await expect(p1.locator('.cursors').getByText('▲ Bob')).toHaveCount(0);
    await two.setOffline(false);
    await expect(p1.getByText('Participants: Alice, Bob')).toBeVisible();
    await expect(p1.locator('.cursors').getByText('▲ Bob')).toHaveCount(0);
    async function draw(page: typeof p1, dx: number) {
      await page.getByRole('button', { name: 'Rectangle', exact: true }).click();
      const b = await page.locator('canvas').boundingBox();
      if (!b) throw Error('Missing canvas');
      await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + dx + 30, b.y + b.height / 2 + 30);
      await page.mouse.up();
    }
    await Promise.all([draw(p1, -100), draw(p2, 80)]);
    await expect
      .poll(async () =>
        p1.evaluate(async (id) => {
          const r = await fetch('/api/boards/' + id);
          return (await r.json()).scene.elements.length;
        }, created.data.id),
      )
      .toBe(2);
    await expect(p1.getByRole('status')).toContainText('0 pending');
    await expect(p2.getByRole('status')).toContainText('0 pending');
    await two.setOffline(true);
    await expect(p2.getByRole('status')).toContainText('Offline');
    await draw(p2, 160);
    await expect(p2.getByRole('status')).toContainText('1 pending');
    await two.setOffline(false);
    await expect(p2.getByRole('status')).toContainText('Connected', { timeout: 20000 });
    await expect(p2.getByRole('status')).toContainText('0 pending');
    await expect
      .poll(async () =>
        p1.evaluate(async (id) => {
          const r = await fetch('/api/boards/' + id);
          return (await r.json()).scene.elements.length;
        }, created.data.id),
      )
      .toBe(3);
    // Both rendered canvases must converge, not merely report a shared server count.
    await expect
      .poll(
        async () =>
          (await p1.locator('canvas').evaluate((el) => el.toDataURL())) ===
          (await p2.locator('canvas').evaluate((el) => el.toDataURL())),
      )
      .toBe(true);
    await two.setOffline(true);
    await expect(p2.getByRole('status')).toContainText('Offline');
    async function moveFirst(page: typeof p1, dx: number, dy: number) {
      await page.getByRole('button', { name: 'Select', exact: true }).click();
      const b = await page.locator('canvas').boundingBox();
      if (!b) throw Error('Missing canvas');
      const x = b.x + b.width / 2 - 85,
        y = b.y + b.height / 2 + 15;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy);
      await page.mouse.up();
    }
    await moveFirst(p2, 40, 0);
    await expect(p2.getByRole('status')).toContainText('1 pending');
    await moveFirst(p1, 0, 60);
    await expect(p1.getByRole('status')).toContainText('0 pending');
    await two.setOffline(false);
    await expect(p2.getByText('Rejected local edit')).toBeVisible({ timeout: 20000 });
    await expect(p2.getByLabel('Rejected operation')).toHaveValue(/expectedVersion/);
    await p1.getByRole('button', { name: 'Collaborative undo' }).click();
    // Undo is a new server operation and must restore the first rectangle's original transform.
    await expect
      .poll(async () =>
        p1.evaluate(async (id) => {
          const data = await (await fetch('/api/boards/' + id)).json();
          return (
            data.scene.elements.find((el: { start: { x: number } }) => el.start.x === -100)
              ?.matrix ?? null
          );
        }, created.data.id),
      )
      .toBeNull();
    const cookie = (await one.cookies()).map((c) => c.name + '=' + c.value).join('; ');
    const raw = connectSocket('http://127.0.0.1:3001', {
      transports: ['websocket'],
      extraHeaders: { Origin: 'http://127.0.0.1:4174', Cookie: cookie },
    });
    try {
      await new Promise<void>((resolve, reject) => {
        raw.once('connect', resolve);
        raw.once('connect_error', reject);
      });
      const snapshot = new Promise<void>((resolve) => raw.once('board:snapshot', () => resolve()));
      raw.emit('board:join', { boardId: created.data.id });
      await snapshot;
      const op = {
        operationId: crypto.randomUUID(),
        boardId: created.data.id,
        elementId: 'duplicate-check',
        expectedVersion: 0,
        kind: 'put',
        element: {
          id: 'duplicate-check',
          kind: 'rectangle',
          start: { x: -300, y: 0 },
          end: { x: -280, y: 20 },
        },
      };
      const send = () =>
        new Promise<{ sequence: number }>((resolve) => {
          raw.once('board:ack', resolve);
          raw.emit('board:operation', op);
        });
      const first = await send(),
        second = await send();
      expect(second.sequence).toBe(first.sequence);
      const conflict = new Promise<{ currentVersion: number }>((resolve) =>
        raw.once('board:conflict', resolve),
      );
      raw.emit('board:operation', { ...op, operationId: crypto.randomUUID() });
      expect((await conflict).currentVersion).toBe(1);
      const resize = {
        ...op,
        operationId: crypto.randomUUID(),
        expectedVersion: 1,
        element: { ...op.element, matrix: [2, 0, 0, 2, 0, 0] },
      };
      const resized = new Promise<void>((resolve) => raw.once('board:ack', () => resolve()));
      raw.emit('board:operation', resize);
      await resized;
      const deletion = new Promise<void>((resolve) => raw.once('board:ack', () => resolve()));
      raw.emit('board:operation', {
        operationId: crypto.randomUUID(),
        boardId: created.data.id,
        elementId: op.elementId,
        expectedVersion: 2,
        kind: 'delete',
      });
      await deletion;
      // Read each browser's durable snapshot, not only the server response.
      for (const page of [p1, p2])
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                new Promise<number | undefined>((resolve) => {
                  const r = indexedDB.open('SketchBoard-Collaboration');
                  r.onsuccess = () => {
                    const q = r.result.transaction('boards').objectStore('boards').getAll();
                    q.onsuccess = () =>
                      resolve(q.result[0]?.snapshot?.versions?.['duplicate-check']);
                  };
                }),
            ),
          )
          .toBe(3);
    } finally {
      raw.disconnect();
    }
    expect(
      (
        await post(p1, '/boards/' + created.data.id + '/share', {
          email: 'bob@collab.test',
          role: 'viewer',
        })
      ).status,
    ).toBe(200);
    const viewerCookie = (await two.cookies()).map((c) => c.name + '=' + c.value).join('; ');
    const viewer = connectSocket('http://127.0.0.1:3001', {
      transports: ['websocket'],
      extraHeaders: { Origin: 'http://127.0.0.1:4174', Cookie: viewerCookie },
    });
    try {
      await new Promise<void>((resolve, reject) => {
        viewer.once('connect', resolve);
        viewer.once('connect_error', reject);
      });
      const snapshot = new Promise<void>((resolve) =>
        viewer.once('board:snapshot', () => resolve()),
      );
      viewer.emit('board:join', { boardId: created.data.id });
      await snapshot;
      const refusal = new Promise<{ reason: string }>((resolve) =>
        viewer.once('board:conflict', resolve),
      );
      viewer.emit('board:operation', {
        operationId: crypto.randomUUID(),
        boardId: created.data.id,
        elementId: 'viewer-denied',
        expectedVersion: 0,
        kind: 'put',
        element: {
          id: 'viewer-denied',
          kind: 'rectangle',
          start: { x: 0, y: 0 },
          end: { x: 10, y: 10 },
        },
      });
      expect((await refusal).reason).toBe('Permission denied.');
    } finally {
      viewer.disconnect();
    }
    const outsider = await browser.newContext();
    try {
      const p3 = await outsider.newPage();
      await p3.goto('/');
      expect(
        (
          await post(p3, '/auth/register', {
            email: 'outsider@collab.test',
            password: 'test-password-123',
            displayName: 'Outsider',
          })
        ).status,
      ).toBe(201);
      const outsiderCookie = (await outsider.cookies())
        .map((c) => c.name + '=' + c.value)
        .join('; ');
      const denied = connectSocket('http://127.0.0.1:3001', {
        transports: ['websocket'],
        extraHeaders: { Origin: 'http://127.0.0.1:4174', Cookie: outsiderCookie },
      });
      try {
        await new Promise<void>((resolve, reject) => {
          denied.once('connect', resolve);
          denied.once('connect_error', reject);
        });
        const refusal = new Promise<{ reason: string }>((resolve) =>
          denied.once('board:conflict', resolve),
        );
        denied.emit('board:join', { boardId: created.data.id });
        expect((await refusal).reason).toBe('Board access denied');
      } finally {
        denied.disconnect();
      }
    } finally {
      await outsider.close();
    }
  } finally {
    await one.close();
    await two.close();
  }
});
