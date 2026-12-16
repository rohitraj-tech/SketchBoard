import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  CommittedOperation,
} from '@sketchboard/shared';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { environment } from '../src/config/environment.js';
import { AuthSession, Board, User, Membership, AcceptedOperation } from '../src/models/index.js';
import { accessToken } from '../src/middleware/security.js';
import { attachRealtime } from '../src/realtime/socket.js';

const users = 110;
const timeoutMs = 60_000;
type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

// Use one account and revocable session per connection. Direct seeding keeps HTTP
// registration limits intact and isolates the cost of the real WebSocket path.
async function seedRoom() {
  await Promise.all(
    [AuthSession, Board, User, Membership, AcceptedOperation].map((model) => model.createIndexes()),
  );
  const accounts = await User.insertMany(
    Array.from({ length: users }, (_, i) => ({
      email: 'load' + i + '@example.test',
      displayName: 'User ' + i,
    })),
  );
  const board = await Board.create({
    title: 'Disposable room',
    ownerId: accounts[0]!._id,
    scene: { version: 1, elements: [] },
  });
  await Membership.insertMany(
    accounts.map(({ _id }, i) => ({
      boardId: board._id,
      userId: _id,
      role: i === 0 ? 'owner' : 'editor',
    })),
  );
  const sessions = await AuthSession.insertMany(
    accounts.map(({ _id }) => ({
      userId: _id,
      tokenHash: randomUUID(),
      expiresAt: new Date(Date.now() + 600_000),
    })),
  );
  return { boardId: String(board._id), sessions };
}

function p95(samples: number[]) {
  assert.equal(samples.length, users);
  return Math.round(samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1]!);
}

async function exercise(base: string, clients: Client[]) {
  const { boardId, sessions } = await seedRoom();
  const joinTimes: number[] = [],
    ackTimes: number[] = [];
  const failures: string[] = [];
  const present = new Set<number>();
  const seen = sessions.map(() => new Map<number, string>());
  const cursors = sessions.map(() => new Set<string>());
  async function waitFor(phase: string, complete: () => boolean) {
    const start = performance.now();
    while (!complete() && !failures.length) {
      if (performance.now() - start > timeoutMs) throw Error(phase + ' timed out');
      await delay(20);
    }
    assert.deepEqual(failures, [], phase + ' failed: ' + failures.slice(0, 3).join(', '));
  }
  const sent = new Map<string, number>();
  sessions.forEach((session, i) => {
    const client: Client = io(base, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      autoConnect: false,
      extraHeaders: {
        Origin: environment.FRONTEND_ORIGIN,
        Cookie: 'access=' + accessToken(String(session.userId), String(session._id)),
      },
    });
    clients.push(client);
    const start = performance.now();
    client.on('connect_error', () => failures.push('handshake'));
    client.on('disconnect', () => failures.push('disconnect'));
    client.on('board:conflict', () => failures.push('conflict'));
    client.on('connect', () => client.emit('board:join', { boardId }));
    client.once('board:snapshot', (snapshot) => {
      if (snapshot.boardId !== boardId || snapshot.sequence !== 0) failures.push('snapshot');
      joinTimes.push(performance.now() - start);
    });
    client.on('presence:update', (event) => {
      if (event.participants.length === users) present.add(i);
    });
    client.on('cursor:update', (event) => {
      if (event.participant) cursors[i]!.add(event.participant.id);
    });
    const record = (event: CommittedOperation) => {
      seen[i]!.set(event.sequence, event.operation.operationId);
    };
    client.on('board:operation', record);
    client.on('board:ack', (event) => {
      const started = sent.get(event.operation.operationId);
      if (started === undefined || event.operation.elementId !== 'rect-' + i)
        failures.push('unexpected ack');
      else ackTimes.push(performance.now() - started);
      record(event);
    });
    client.connect();
  });
  await waitFor('join', () => joinTimes.length === users && present.size === users);
  const start = performance.now();
  clients.forEach((client, i) => {
    client.emit('cursor:update', { boardId, x: i, y: i });
    const operationId = randomUUID(),
      elementId = 'rect-' + i;
    sent.set(operationId, performance.now());
    client.emit('board:operation', {
      operationId,
      boardId,
      elementId,
      kind: 'put',
      expectedVersion: 0,
      element: {
        id: elementId,
        kind: 'rectangle',
        start: { x: i, y: i },
        end: { x: i + 5, y: i + 5 },
      },
    });
  });
  await waitFor(
    'broadcast',
    () =>
      ackTimes.length === users &&
      seen.every((events) => events.size === users) &&
      cursors.every((ids) => ids.size === users - 1),
  );
  const elapsed = Math.round(performance.now() - start);
  // Compare every observer with durable database order, independent of delivery order.
  const history = await AcceptedOperation.find({ boardId }).sort({ sequence: 1 }).lean();
  const board = await Board.findById(boardId).lean();
  assert.equal(board?.revision, users);
  assert.equal(history.length, users);
  assert.deepEqual(
    board?.scene.elements,
    history.map((entry) => entry.payload.operation.element),
  );
  for (const events of seen)
    for (const entry of history) assert.equal(events.get(entry.sequence), entry.operationId);
  assert.deepEqual(failures, []);
  console.info({
    users,
    joinP95Ms: p95(joinTimes),
    ackP95Ms: p95(ackTimes),
    broadcastCompleteMs: elapsed,
    verifiedSequencesPerClient: users,
    cursorsPerClient: users - 1,
  });
}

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
