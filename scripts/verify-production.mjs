import process from 'node:process';
import console from 'node:console';
import { setTimeout, clearTimeout } from 'node:timers';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { io } from 'socket.io-client';

// Exercise the compiled production entry point using an isolated disposable replica set.
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
let server;
let socket;
try {
  const port = await new Promise((resolve, reject) => {
    const listener = createServer();
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const address = listener.address();
      listener.close(() => resolve(address.port));
    });
  });
  const origin = 'https://release.example.test';
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    MONGODB_URI: mongo.getUri(),
    JWT_SECRET: randomBytes(48).toString('hex'),
    FRONTEND_ORIGIN: origin,
    TRUST_PROXY_HOPS: '0',
  };
  await promisify(execFile)(process.execPath, ['apps/server/dist/config/createIndexes.js'], {
    env,
  });
  server = spawn(process.execPath, ['apps/server/dist/index.js'], {
    env,
    stdio: 'ignore',
    windowsHide: true,
  });
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      ready = (await globalThis.fetch(base + '/ready')).ok;
      if (ready) break;
    } catch {
      // The child may still be connecting to the replica set; retry before failing the check.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw Error('Production server did not become ready.');
  const page = await globalThis.fetch(base + '/');
  if (!page.ok || !(await page.text()).includes('<div id="root">'))
    throw Error('Production frontend was not served.');
  const register = await globalThis.fetch(base + '/api/auth/register', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'release@example.test',
      password: 'release-test-password',
      displayName: 'Release test',
    }),
  });
  if (register.status !== 201) throw Error(`Production registration returned ${register.status}.`);
  const cookies = register.headers.getSetCookie();
  if (
    cookies.length !== 2 ||
    cookies.some(
      (cookie) =>
        !/HttpOnly/i.test(cookie) || !/Secure/i.test(cookie) || !/SameSite=Strict/i.test(cookie),
    )
  )
    throw Error('Production authentication cookies lack required attributes.');
  const cookie = cookies.map((value) => value.split(';')[0]).join('; ');
  const created = await globalThis.fetch(base + '/api/boards', {
    method: 'POST',
    headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Release check' }),
  });
  if (created.status !== 201) throw Error(`Production board creation returned ${created.status}.`);
  const board = await created.json();
  socket = io(base, {
    transports: ['websocket'],
    extraHeaders: { Origin: origin, Cookie: cookie },
    reconnection: false,
    timeout: 5000,
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Production WebSocket snapshot timed out.')), 5000);
    socket.once('connect_error', reject);
    socket.once('connect', () => socket.emit('board:join', { boardId: board.id }));
    socket.once('board:snapshot', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  console.log(
    'Production smoke passed: indexes, readiness, frontend, secure cookies, board creation and WebSocket join.',
  );
} finally {
  socket?.disconnect();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once('exit', resolve));
  }
  await mongo.stop();
}
