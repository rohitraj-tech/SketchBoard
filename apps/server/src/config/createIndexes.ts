import { connectDatabase, disconnectDatabase } from './database.js';
import { environment } from './environment.js';
import { log } from './logger.js';
import {
  User,
  Board,
  Membership,
  BoardRevision,
  AcceptedOperation,
  AuthSession,
} from '../models/index.js';

/** Run as a deployment migration; startup does not silently build indexes on production data. */
try {
  await connectDatabase(environment.MONGODB_URI);
  for (const collection of [User, Board, Membership, BoardRevision, AcceptedOperation, AuthSession])
    await collection.createIndexes();
  log('info', 'indexes_created');
} catch (error) {
  log('error', 'index_creation_failed', {
    errorName: error instanceof Error ? error.name : 'UnknownError',
  });
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
