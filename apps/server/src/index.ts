import { createApp } from './app.js';
import { environment } from './config/environment.js';
import {
  connectDatabase,
  disconnectDatabase,
  requireTransactionTopology,
} from './config/database.js';
import { log } from './config/logger.js';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import { attachRealtime } from './realtime/socket.js';

const shutdownTimeoutMs = 10000;
let server: Server | undefined,
  stopping = false;
let sockets: ReturnType<typeof attachRealtime> | undefined;
/** Stop accepting requests, drain existing connections, and then close the database. */
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log('info', 'shutdown_started', { signal });
  const timer = setTimeout(() => {
    log('error', 'shutdown_timeout');
    process.exit(1);
  }, shutdownTimeoutMs);
  timer.unref();
  try {
    // Disconnect long-lived sockets before waiting for the HTTP server to drain.
    if (sockets) {
      sockets.disconnectSockets(true);
      sockets.engine.close();
    }
    if (server)
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => (error ? reject(error) : resolve())),
      );
    await sockets?.drainWrites();
    await disconnectDatabase();
    clearTimeout(timer);
  } catch (error) {
    log('error', 'shutdown_failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    clearTimeout(timer);
    process.exitCode = 1;
  }
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

async function start() {
  try {
    await connectDatabase(environment.MONGODB_URI);
    if (environment.NODE_ENV === 'production') await requireTransactionTopology();
    // A signal received while connecting prevents the listener from opening during shutdown.
    if (stopping) {
      await disconnectDatabase();
      return;
    }
    server = createServer(createApp());
    sockets = attachRealtime(server);
    // Containers normally listen on all IPv4 interfaces. Isolated checks use loopback.
    server.listen(environment.PORT, environment.BIND_HOST, () =>
      log('info', 'server_listening', { port: environment.PORT }),
    );
    server.on('error', (error) => {
      log('error', 'server_listen_failed', { errorName: error.name });
      process.exitCode = 1;
      void shutdown('listen_error');
    });
  } catch (error) {
    log('error', 'startup_failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    process.exitCode = 1;
    await disconnectDatabase();
  }
}
void start();
