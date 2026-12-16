import { createServer } from 'node:http';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import assert from 'node:assert/strict';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { attachRealtime } from '../src/realtime/socket.js';
import { exercise, type Client } from './load.js';

// Never load-test a configured URI or remote host. Both endpoints are disposable.
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const clients: Client[] = [];
const http = createServer();
const realtime = attachRealtime(http);
try {
  await connectDatabase(mongo.getUri());
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(0, '127.0.0.1', resolve);
  });
  const address = http.address();
  assert(address && typeof address !== 'string');
  await exercise('http://127.0.0.1:' + address.port, clients);
} finally {
  for (const client of clients) client.disconnect();
  await realtime.close();
  await realtime.drainWrites();
  await disconnectDatabase();
  await mongo.stop();
}
