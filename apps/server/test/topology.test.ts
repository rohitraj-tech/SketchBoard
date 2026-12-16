import { MongoMemoryServer } from 'mongodb-memory-server';
import { expect, it } from 'vitest';
import {
  connectDatabase,
  disconnectDatabase,
  requireTransactionTopology,
  TransactionTopologyError,
} from '../src/config/database.js';

it('rejects a reachable standalone MongoDB before production starts listening', async () => {
  const standalone = await MongoMemoryServer.create();
  try {
    await connectDatabase(standalone.getUri());
    await expect(requireTransactionTopology()).rejects.toBeInstanceOf(TransactionTopologyError);
  } finally {
    await disconnectDatabase();
    await standalone.stop();
  }
}, 120000);
