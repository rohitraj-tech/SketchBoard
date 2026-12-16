import mongoose from 'mongoose';
import { log } from './logger.js';
let registered = false;
/** A standalone node accepts connections but cannot commit multi-document board edits. */
export class TransactionTopologyError extends Error {
  override name = 'TransactionTopologyError';
}

/** Reject standalone deployments before production traffic reaches a misleadingly healthy API. */
export async function requireTransactionTopology() {
  const db = mongoose.connection.db;
  if (!db) throw new TransactionTopologyError('Database connection unavailable.');
  const hello = await db.admin().command({ hello: 1 });
  // A replica set identifies itself by name. A sharded cluster responds through mongos.
  // This topology check cannot establish write privileges or guarantee future availability.
  if (!hello.setName && hello.msg !== 'isdbgrid')
    throw new TransactionTopologyError('Board transactions require a replica set or mongos.');
}

/** Attach lifecycle listeners once; never log the connection URI which can contain credentials. */
export async function connectDatabase(uri: string) {
  if (!registered) {
    mongoose.connection.on('disconnected', () => log('warn', 'database_disconnected'));
    mongoose.connection.on('error', () => log('error', 'database_connection_error'));
    registered = true;
  }
  // Disable buffering so failures are returned promptly rather than accumulating unbounded requests.
  mongoose.set('bufferCommands', false);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, autoIndex: false });
  log('info', 'database_connected');
}
/** Close the shared connection only after HTTP and WebSocket traffic has stopped. */
export async function disconnectDatabase() {
  await mongoose.disconnect();
  log('info', 'database_closed');
}
let pendingProbe: Promise<boolean> | undefined;
/** Connection state can lag a network failure. Share an in-flight bounded ping
 * across simultaneous probes, then discard the result so recovery is visible. */
export async function databaseReady() {
  const { db, readyState } = mongoose.connection;
  if (!db || readyState !== 1) return false;
  pendingProbe ??= db
    .command({ ping: 1 }, { timeoutMS: 1500 })
    .then((result) => result.ok === 1)
    .catch((error: unknown) => {
      log('warn', 'database_probe_failed', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      return false;
    })
    .finally(() => {
      pendingProbe = undefined;
    });
  return pendingProbe;
}
