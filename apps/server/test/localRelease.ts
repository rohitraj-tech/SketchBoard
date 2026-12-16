import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const host = '127.0.0.1';

async function availablePort(): Promise<number> {
  const probe = createServer();
  return new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, host, () => {
      const address = probe.address();
      probe.close(() => {
        if (!address || typeof address === 'string') reject(Error('Missing test port.'));
        else resolve(address.port);
      });
    });
  });
}

async function waitForRelease(server: ChildProcess, base: string) {
  const deadline = performance.now() + 30_000;
  while (performance.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null)
      throw Error('Compiled server exited before readiness.');
    try {
      const response = await fetch(base + '/ready', { signal: AbortSignal.timeout(2000) });
      const status = (await response.json()) as { status?: string };
      if (response.ok && status.status === 'ready') return;
    } catch (error) {
      // Refusal is expected only during startup. A malformed readiness response is a failure.
      if (
        !(error instanceof TypeError) ||
        (error.cause as NodeJS.ErrnoException)?.code !== 'ECONNREFUSED'
      )
        throw error;
    }
    await delay(100);
  }
  throw Error('Production server did not become ready within 30 seconds.');
}

/** Run the compiled service on loopback with disposable credentials and MongoDB.
 * No caller can supply a destination or reuse a configured production database.
 * This file also runs directly under Node 24 through the release smoke script. */
export async function withLocalRelease(
  run: (release: { base: string; origin: string; uri: string; secret: string }) => Promise<void>,
) {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  let server: ChildProcess | undefined;
  try {
    const port = await availablePort();
    const origin = 'https://release.example.test';
    const uri = mongo.getUri();
    const secret = randomBytes(48).toString('hex');
    const env = {
      ...process.env,
      NODE_ENV: 'production',
      BIND_HOST: host,
      PORT: String(port),
      MONGODB_URI: uri,
      JWT_SECRET: secret,
      FRONTEND_ORIGIN: origin,
      TRUST_PROXY_HOPS: '0',
    };
    await promisify(execFile)(process.execPath, ['apps/server/dist/config/createIndexes.js'], {
      env,
    });
    server = spawn(process.execPath, ['apps/server/dist/index.js'], {
      env,
      stdio: ['ignore', 'ignore', 'inherit'],
      windowsHide: true,
    });
    await new Promise<void>((resolve, reject) => {
      server!.once('error', reject);
      server!.once('spawn', resolve);
    });
    const base = 'http://' + host + ':' + port;
    await waitForRelease(server, base);
    await run({ base, origin, uri, secret });
  } finally {
    try {
      if (server?.pid && server.exitCode === null && server.signalCode === null) {
        const stopped = new Promise<void>((resolve) => server!.once('exit', () => resolve()));
        server.kill();
        await stopped;
      }
    } finally {
      await mongo.stop();
    }
  }
}
