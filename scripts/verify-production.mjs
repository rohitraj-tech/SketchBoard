import console from 'node:console';
import { setTimeout, clearTimeout } from 'node:timers';
import { io } from 'socket.io-client';
import { withLocalRelease } from '../apps/server/test/localRelease.ts';
import { probeService } from '../apps/server/src/operations/probe.ts';

await withLocalRelease(async ({ base, origin }) => {
  await probeService(base);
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
  const socket = io(base, {
    transports: ['websocket'],
    extraHeaders: { Origin: origin, Cookie: cookie },
    reconnection: false,
    timeout: 5000,
  });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error('Production WebSocket snapshot timed out.')),
        5000,
      );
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
    socket.disconnect();
  }
});
