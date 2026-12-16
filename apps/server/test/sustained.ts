import { withLocalRelease } from './localRelease.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import type { Client } from './load.js';

// Initialize the signing helper only after the disposable environment is set.
// Never seed a database selected by a shell variable or accept a target URL.
await withLocalRelease(async ({ base, origin, uri, secret }) => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    JWT_SECRET: secret,
    FRONTEND_ORIGIN: origin,
    MONGODB_URI: uri,
  });
  const { exercise } = await import('./load.js');
  const clients: Client[] = [];
  try {
    await connectDatabase(uri);
    await exercise(base, clients, 'sustained');
  } finally {
    for (const client of clients) client.disconnect();
    await disconnectDatabase();
  }
});
