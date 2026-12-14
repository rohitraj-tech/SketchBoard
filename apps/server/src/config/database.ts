import mongoose from 'mongoose';
import { log } from './logger.js';
let registered = false;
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
export async function disconnectDatabase() {
  await mongoose.disconnect();
  log('info', 'database_closed');
}
export function databaseReady() {
  return mongoose.connection.readyState === 1;
}
