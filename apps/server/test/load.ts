import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { io, type Socket } from 'socket.io-client';
import type {
  BoardOperation,
  ClientToServerEvents,
  ServerToClientEvents,
  CommittedOperation,
} from '@sketchboard/shared';
import { environment } from '../src/config/environment.js';
import { AuthSession, Board, User, Membership, AcceptedOperation } from '../src/models/index.js';
import { accessToken } from '../src/middleware/security.js';

const users = 110;
const timeoutMs = 60_000;
export type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

// Use one account and revocable session per connection. Direct seeding keeps HTTP
// registration limits intact and isolates the cost of the real WebSocket path.
async function seedRoom() {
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

function p95(samples: number[], count: number) {
  assert.equal(samples.length, count);
  return Math.round(samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1]!);
}

type EditSample = { start: number; operation: BoardOperation; deliveries: number };

// Each client owns a single rectangle. The first round inserts it, then the
// version and position both advance once per round without intentional conflicts.
function rectangleEdit(boardId: string, i: number, version: number): BoardOperation {
  const x = i + version,
    y = i - version;
  const elementId = 'rect-' + i;
  return {
    operationId: randomUUID(),
    boardId,
    elementId,
    expectedVersion: version,
    kind: 'put',
    element: { id: elementId, kind: 'rectangle', start: { x, y }, end: { x: x + 5, y: y + 5 } },
  };
}

async function verifyHistory(
  boardId: string,
  rounds: number,
  sent: Map<string, EditSample>,
  seen: Map<number, string>[],
) {
  const total = users * rounds;
  // Reconstruct z-order from committed insertions. Updating the same key in
  // a Map preserves its first position, matching the server's replacement rule.
  const history = await AcceptedOperation.find({ boardId }).sort({ sequence: 1 }).lean();
  const board = await Board.findById(boardId).lean();
  assert.equal(board?.revision, total);
  assert.equal(history.length, total);
  const finalScene = new Map<string, BoardOperation['element']>();
  for (const entry of history) {
    const expected = sent.get(entry.operationId)?.operation;
    assert(expected);
    assert.deepEqual(entry.payload.operation, expected);
    assert.equal(entry.payload.elementVersion, expected.expectedVersion + 1);
    finalScene.set(expected.elementId, expected.element);
    for (const events of seen) assert.equal(events.get(entry.sequence), entry.operationId);
  }
  assert.equal(finalScene.size, users);
  assert.deepEqual(board?.scene.elements, [...finalScene.values()]);
  assert.deepEqual(
    board?.elementVersions,
    Object.fromEntries([...finalScene.keys()].map((id) => [id, rounds])),
  );
}

/** The burst and sustained profiles share the same session, fan-out and durability checks. */
export async function exercise(
  base: string,
  clients: Client[],
  profile: 'burst' | 'sustained' = 'burst',
) {
  const rounds = profile === 'burst' ? 1 : 10;
  const intervalMs = profile === 'burst' ? 0 : 100;
  const total = users * rounds;
  // In sustained mode the release migration owns index creation.
  if (profile === 'burst') {
    await Promise.all(
      [AuthSession, Board, User, Membership, AcceptedOperation].map((model) =>
        model.createIndexes(),
      ),
    );
  }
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
  const sent = new Map<string, EditSample>();
  const allPeersMs: number[] = [];
  const acknowledged = new Set<string>();
  let cursorDeliveries = 0;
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
      if (event.participant) {
        cursors[i]!.add(event.participant.id);
        cursorDeliveries++;
      }
    });
    const record = (event: CommittedOperation) => {
      const id = event.operation.operationId;
      const sample = sent.get(id);
      if (!sample || seen[i]!.has(event.sequence) || event.sequence !== seen[i]!.size + 1) {
        failures.push('unknown, duplicate or out-of-order delivery');
        return;
      }
      seen[i]!.set(event.sequence, id);
      if (++sample.deliveries === users) allPeersMs.push(performance.now() - sample.start);
    };
    client.on('board:operation', record);
    client.on('board:ack', (event) => {
      const started = sent.get(event.operation.operationId);
      if (
        !started ||
        acknowledged.has(event.operation.operationId) ||
        event.operation.elementId !== 'rect-' + i
      )
        failures.push('unexpected ack');
      else {
        acknowledged.add(event.operation.operationId);
        ackTimes.push(performance.now() - started.start);
      }
      record(event);
    });
    client.connect();
  });
  await waitFor('join', () => joinTimes.length === users && present.size === users);
  // Use absolute deadlines, independent of acknowledgement speed. Waiting for
  // each reply before sending would hide a growing backlog under load.
  const start = performance.now();
  let maxPending = 0;
  let maxScheduleLagMs = 0;
  let probes = 0;
  for (let index = 0; index < total; index++) {
    const due = start + index * intervalMs;
    if (due > performance.now()) await delay(due - performance.now());
    if (failures.length) throw Error('During load: ' + failures[0]);
    const i = index % users;
    const version = Math.floor(index / users);
    const client = clients[i]!;
    const operation = rectangleEdit(boardId, i, version);
    const now = performance.now();
    maxScheduleLagMs = Math.max(maxScheduleLagMs, now - due);
    sent.set(operation.operationId, { start: now, operation, deliveries: 0 });
    client.emit('cursor:update', { boardId, x: i + version, y: i - version });
    client.emit('board:operation', operation);
    maxPending = Math.max(maxPending, sent.size - acknowledged.size);
    if (profile === 'sustained' && i === users - 1) {
      const response = await fetch(base + '/ready', { signal: AbortSignal.timeout(5000) });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status: 'ready', database: 'connected' });
      probes++;
      console.info({ round: version + 1, sent: sent.size, acknowledged: acknowledged.size });
    }
  }
  await waitFor(
    'broadcast',
    () =>
      acknowledged.size === total &&
      allPeersMs.length === total &&
      cursors.every((ids) => ids.size === users - 1),
  );
  const elapsed = Math.round(performance.now() - start);

  await verifyHistory(boardId, rounds, sent, seen);
  assert.deepEqual(failures, []);
  console.info({
    profile,
    users,
    rounds,
    intervalMs,
    total,
    probes,
    joinP95Ms: p95(joinTimes, users),
    ackP95Ms: p95(ackTimes, total),
    allClientsP95Ms: p95(allPeersMs, total),
    broadcastCompleteMs: elapsed,
    maxPending,
    maxScheduleLagMs: Math.round(maxScheduleLagMs),
    verifiedSequencesPerClient: total,
    cursorsPerClient: users - 1,
    cursorDeliveries,
  });
}
