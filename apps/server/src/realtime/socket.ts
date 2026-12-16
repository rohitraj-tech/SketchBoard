import { Server, type Socket } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { environment } from '../config/environment.js';
import { AuthSession, Board, Membership, User } from '../models/index.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  BoardSnapshot,
  Participant,
  BoardOperation,
  CursorUpdate,
} from '@sketchboard/shared';
import { boardId, cursorSchema, operationSchema } from './schema.js';
import { acceptOperation, OperationConflict } from './operations.js';
import { log } from '../config/logger.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type Identity = {
  userId: string;
  sessionId: string;
  expiresAt: number;
  participant: Participant;
  room?: string;
  cursor?: CursorUpdate;
};
class SessionError extends Error {}
/** Attach once to the HTTP server. No client-supplied user identity or room role is trusted. */
export function attachRealtime(http: HttpServer) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(http, {
    transports: ['websocket'],
    cors: { origin: environment.FRONTEND_ORIGIN, credentials: true },
    allowRequest: (req, done) => done(null, req.headers.origin === environment.FRONTEND_ORIGIN),
    maxHttpBufferSize: 512 * 1024,
  });
  const identities = new Map<string, Identity>();
  const presenceGeneration = new Map<string, symbol>();
  const boardWrites = new Map<string, Promise<void>>();

  // All operations on a board update one revision counter. Let the current write
  // finish before another competes for that same MongoDB document. Other boards
  // proceed independently. MongoDB still enforces atomicity and element versions.
  async function inBoardOrder(room: string, write: () => Promise<void>) {
    const previous = boardWrites.get(room) ?? Promise.resolve();
    // A failed predecessor reports its own conflict and must not poison this queue.
    const current = previous.then(write, write);
    boardWrites.set(room, current);
    try {
      await current;
    } finally {
      if (boardWrites.get(room) === current) boardWrites.delete(room);
    }
  }
  async function principal(socket: AppSocket) {
    const state = identities.get(socket.id);
    if (!state) throw new SessionError('Session unavailable');
    // Only the handshake can assign these verified claims. Keep the expiration
    // check on every event without retaining the raw bearer token in the registry.
    if (state.expiresAt <= Date.now()) throw new SessionError('Session expired');
    if (
      !(await AuthSession.exists({
        _id: state.sessionId,
        userId: state.userId,
        expiresAt: { $gt: new Date() },
      }))
    )
      throw new SessionError('Session revoked');
    return state;
  }
  io.use(async (socket, next) => {
    try {
      const raw = socket.handshake.headers.cookie ?? '';
      const token = raw
        .split(';')
        .map((x) => x.trim())
        .find((x) => x.startsWith('access='))
        ?.slice(7);
      if (!token) throw Error('Missing session');
      const claims = jwt.verify(decodeURIComponent(token), environment.JWT_SECRET, {
        algorithms: ['HS256'],
        issuer: 'sketchboard',
        audience: 'sketchboard-web',
      });
      if (
        typeof claims === 'string' ||
        typeof claims.sub !== 'string' ||
        typeof claims.sid !== 'string' ||
        typeof claims.exp !== 'number' ||
        !/^[a-f0-9]{24}$/i.test(claims.sub) ||
        !/^[a-f0-9]{24}$/i.test(claims.sid)
      )
        throw Error('Invalid session');
      if (
        !(await AuthSession.exists({
          _id: claims.sid,
          userId: claims.sub,
          expiresAt: { $gt: new Date() },
        }))
      )
        throw Error('Session revoked');
      const user = await User.findById(claims.sub).select('displayName').lean();
      if (!user) throw Error('Unknown user');
      // Deterministic color is stable per user without exposing credentials.
      let hash = 0;
      for (const ch of claims.sub) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
      socket.data.identity = {
        userId: claims.sub,
        sessionId: claims.sid,
        expiresAt: claims.exp * 1000,
        participant: {
          id: claims.sub,
          name: user.displayName,
          color: 'hsl(' + (hash % 360) + ' 62% 46%)',
        },
      } satisfies Identity;
      next();
    } catch {
      next(new Error('Authentication required'));
    }
  });
  function presence(room: string) {
    // Coalesce simultaneous joins and disconnects. During shutdown the room
    // empties in one turn, so no new database reads race connection teardown.
    const generation = Symbol();
    presenceGeneration.set(room, generation);
    void (async () => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      if (presenceGeneration.get(room) !== generation) return;
      const peers = await authorizedPeers(room);
      // Slower database reads must not overwrite a newer join/leave notification.
      if (presenceGeneration.get(room) !== generation) return;
      const participants = [
        ...new Map(
          peers.flatMap((peer) => {
            const state = identities.get(peer.id);
            return state ? [[state.userId, state.participant] as const] : [];
          }),
        ).values(),
      ];
      for (const peer of peers) peer.emit('presence:update', { boardId: room, participants });
      presenceGeneration.delete(room);
    })().catch((error) =>
      log('error', 'presence_update_failed', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      }),
    );
  }
  async function authorizedPeers(room: string): Promise<AppSocket[]> {
    // This server uses one in-process adapter. Copy the current recipients before
    // awaiting I/O so a newly joined socket never inherits someone else's checks.
    const recipients: { peer: AppSocket; state: Identity }[] = [];
    for (const id of io.sockets.adapter.rooms.get(room) ?? []) {
      const peer = io.sockets.sockets.get(id);
      const state = identities.get(id);
      if (peer && state?.room === room) recipients.push({ peer, state });
    }
    if (!recipients.length) return [];
    const peers: AppSocket[] = [];

    // Two indexed reads per broadcast replace two sequential reads per recipient.
    // Results are scoped to this delivery only: logout and revocation must take
    // effect on the next broadcast even when the socket remains connected.
    try {
      const [sessions, memberships] = await Promise.all([
        AuthSession.find({ _id: { $in: recipients.map(({ state }) => state.sessionId) } })
          .select('userId expiresAt')
          .lean(),
        Membership.find({
          boardId: room,
          userId: { $in: recipients.map(({ state }) => state.userId) },
        })
          .select('userId')
          .lean(),
      ]);
      const active = new Map(sessions.map((session) => [String(session._id), session]));
      const members = new Set(memberships.map((member) => String(member.userId)));
      for (const { peer, state } of recipients) {
        if (!peer.connected || state.room !== room || !peer.rooms.has(room)) continue;
        const session = active.get(state.sessionId);
        const now = Date.now();
        if (
          !session ||
          String(session.userId) !== state.userId ||
          session.expiresAt.getTime() <= now ||
          state.expiresAt <= now ||
          !members.has(state.userId)
        ) {
          peer.disconnect(true);
          continue;
        }
        peers.push(peer);
      }
      return peers;
    } catch (error) {
      // The write may already be acknowledged. Force a fresh join and snapshot
      // instead of reporting a conflict for an operation that actually committed.
      log('error', 'broadcast_authorization_failed', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      for (const { peer, state } of recipients) if (state.room === room) peer.disconnect(true);
      return [];
    }
  }

  // At most one pending position per sender and one authorization pass in flight
  // per room. A slow database delays cursors instead of accumulating stale frames.
  const cursorRooms = new Set<string>();
  const cursorIntervalMs = 50;
  function scheduleCursors(room: string) {
    if (cursorRooms.has(room)) return;
    cursorRooms.add(room);
    setTimeout(() => {
      void flushCursors(room).catch((error) =>
        log('error', 'cursor_broadcast_failed', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
    }, cursorIntervalMs);
  }
  async function flushCursors(room: string) {
    try {
      // Filter both senders and recipients with the same current permission checks.
      const peers = await authorizedPeers(room);
      for (const sender of peers) {
        const state = identities.get(sender.id);
        if (state?.cursor?.boardId !== room) continue;
        const update = { ...state.cursor, participant: state.participant };
        delete state.cursor;
        for (const peer of peers) if (peer !== sender) peer.emit('cursor:update', update);
      }
    } finally {
      cursorRooms.delete(room);
      // A new socket may have joined after the query captured the recipient list.
      for (const id of io.sockets.adapter.rooms.get(room) ?? []) {
        if (identities.get(id)?.cursor?.boardId === room) {
          scheduleCursors(room);
          break;
        }
      }
    }
  }
  io.on('connection', (socket) => {
    // Only connected sockets enter the registry, so aborted handshakes cannot leak entries.
    identities.set(socket.id, socket.data.identity as Identity);
    let runningOperations = 0;
    async function join(value: unknown) {
      try {
        const parsed = boardId.parse(value),
          state = await principal(socket);
        const member = await Membership.findOne({ boardId: parsed, userId: state.userId }).lean();
        if (!member) throw Error('Board access denied');
        if (state.room && state.room !== parsed) {
          const old = state.room;
          delete state.cursor;
          delete state.room;
          await socket.leave(old);
          presence(old);
        }
        // Subscribe before reading. A client that sees a newer commit first will request a newer snapshot.
        await socket.join(parsed);
        state.room = parsed;
        const board = await Board.findById(parsed).select('scene revision elementVersions').lean();
        if (!board) throw Error('Board unavailable');
        const scene = board.scene as { elements: Record<string, unknown>[] };
        const snapshot: BoardSnapshot = {
          boardId: parsed,
          sequence: board.revision,
          elements: scene.elements,
          versions: (board.elementVersions ?? {}) as Record<string, number>,
          role: member.role as BoardSnapshot['role'],
        };
        socket.emit('board:snapshot', snapshot);
        presence(parsed);
      } catch (error) {
        if (error instanceof SessionError) {
          socket.disconnect(true);
          return;
        }
        const state = identities.get(socket.id);
        if (state?.room) {
          const old = state.room;
          delete state.cursor;
          delete state.room;
          await socket.leave(old);
          presence(old);
        }
        socket.emit('board:conflict', {
          operation: {
            boardId: String(value),
            elementId: '',
            operationId: '',
            expectedVersion: 0,
            kind: 'delete',
          },
          reason:
            error instanceof Error && error.message === 'Board access denied'
              ? 'Board access denied'
              : 'Unable to join board.',
        });
      }
    }
    socket.on('board:join', (data) => {
      void join(data?.boardId);
    });
    socket.on('board:resync', (data) => {
      void join(data?.boardId);
    });
    socket.on('board:leave', (data) => {
      void (async () => {
        const state = identities.get(socket.id);
        if (state?.room === data?.boardId) {
          const old = state.room;
          delete state.cursor;
          delete state.room;
          await socket.leave(old);
          presence(old);
        }
      })();
    });
    socket.on('board:operation', (data) => {
      void (async () => {
        if (runningOperations >= 8) {
          socket.disconnect(true);
          return;
        }
        runningOperations++;
        try {
          const parsed = operationSchema.safeParse(data);
          if (!parsed.success) {
            socket.emit('board:conflict', {
              operation: data as BoardOperation,
              reason: 'Invalid operation payload.',
            });
            return;
          }
          const op = parsed.data as BoardOperation;
          try {
            if (identities.get(socket.id)?.room !== op.boardId)
              throw new OperationConflict('Join the board first.');
            await inBoardOrder(op.boardId, async () => {
              // Recheck the session and room after waiting. Membership is checked
              // inside the write transaction, including retries of earlier IDs.
              const state = await principal(socket);
              if (state.room !== op.boardId) throw new OperationConflict('Join the board first.');
              const accepted = await acceptOperation(op, state.userId);
              socket.emit('board:ack', accepted.committed);
              // Rebroadcasting an already committed ID repairs a lost broadcast after a crash.
              // Recipients discard sequences they have already applied.
              for (const peer of await authorizedPeers(op.boardId)) {
                if (peer.id !== socket.id) peer.emit('board:operation', accepted.committed);
              }
            });
          } catch (error) {
            if (error instanceof SessionError) {
              socket.disconnect(true);
              return;
            }
            const reason =
              error instanceof OperationConflict ? error.message : 'Operation could not be saved.';
            if (!(error instanceof OperationConflict))
              log('error', 'collaboration_operation_failed', {
                errorName: error instanceof Error ? error.name : 'UnknownError',
              });
            socket.emit('board:conflict', {
              operation: op,
              reason,
              ...(error instanceof OperationConflict && error.currentVersion !== undefined
                ? { currentVersion: error.currentVersion }
                : {}),
            });
          }
        } finally {
          runningOperations--;
        }
      })();
    });
    socket.on('cursor:update', (data) => {
      const parsed = cursorSchema.safeParse(data);
      const state = identities.get(socket.id);
      if (!parsed.success || !state || state.room !== parsed.data.boardId) return;
      state.cursor = parsed.data;
      scheduleCursors(state.room);
    });
    socket.on('disconnect', () => {
      const state = identities.get(socket.id);
      identities.delete(socket.id);
      if (state?.room) presence(state.room);
    });
  });
  // Disconnect first to stop admission, then await each board's last scheduled
  // write. Earlier failures are reported by the submitting socket handler.
  return Object.assign(io, {
    async drainWrites() {
      await Promise.allSettled([...boardWrites.values()]);
    },
  });
}
