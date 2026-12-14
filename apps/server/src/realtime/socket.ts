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
} from '@sketchboard/shared';
import { boardId, cursorSchema, operationSchema } from './schema.js';
import { acceptOperation, OperationConflict } from './operations.js';
import { log } from '../config/logger.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type Identity = {
  userId: string;
  token: string;
  participant: Participant;
  room?: string;
  lastCursor: number;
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
  const presenceGeneration = new Map<string, number>();
  async function principal(socket: AppSocket) {
    const state = identities.get(socket.id);
    if (!state) throw new SessionError('Session unavailable');
    let claims: jwt.JwtPayload | string;
    try {
      claims = jwt.verify(state.token, environment.JWT_SECRET, {
        algorithms: ['HS256'],
        issuer: 'sketchboard',
        audience: 'sketchboard-web',
      });
    } catch {
      throw new SessionError('Session expired');
    }
    if (
      typeof claims === 'string' ||
      claims.sub !== state.userId ||
      typeof claims.sid !== 'string' ||
      !/^[a-f0-9]{24}$/i.test(claims.sid)
    )
      throw new SessionError('Invalid session');
    if (
      !(await AuthSession.exists({
        _id: claims.sid,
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
        token: decodeURIComponent(token),
        participant: {
          id: claims.sub,
          name: user.displayName,
          color: 'hsl(' + (hash % 360) + ' 62% 46%)',
        },
        lastCursor: 0,
      } satisfies Identity;
      next();
    } catch {
      next(new Error('Authentication required'));
    }
  });
  function presence(room: string) {
    const generation = (presenceGeneration.get(room) ?? 0) + 1;
    presenceGeneration.set(room, generation);
    void (async () => {
      const peers: AppSocket[] = [];
      await authorized(room, (peer) => peers.push(peer));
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
      if (!peers.length) presenceGeneration.delete(room);
    })().catch((error) =>
      log('error', 'presence_update_failed', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      }),
    );
  }
  async function authorized(room: string, send: (peer: AppSocket) => void) {
    // A long-lived room is not an authorization grant: sessions and memberships can be revoked.
    const peers = await io.in(room).fetchSockets();
    for (const peer of peers) {
      const local = io.sockets.sockets.get(peer.id);
      if (!local) continue;
      try {
        const state = await principal(local);
        if (!(await Membership.exists({ boardId: room, userId: state.userId })))
          throw Error('Membership revoked');
        send(local);
      } catch {
        local.disconnect(true);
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
          delete state.room;
          await socket.leave(old);
          presence(old);
        }
        // Subscribe before reading the snapshot. Sequence-aware clients buffer or resync after concurrent events.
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
          reason: error instanceof Error ? error.message : 'Unable to join board.',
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
            const state = await principal(socket);
            if (state.room !== op.boardId) throw new OperationConflict('Join the board first.');
            const accepted = await acceptOperation(op, state.userId);
            socket.emit('board:ack', accepted.committed);
            // Rebroadcasting an already committed ID repairs a lost broadcast after a crash.
            // Recipients discard sequences they have already applied.
            await authorized(op.boardId, (peer) => {
              if (peer.id !== socket.id) peer.emit('board:operation', accepted.committed);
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
      void (async () => {
        const parsed = cursorSchema.safeParse(data);
        if (!parsed.success) return;
        const existing = identities.get(socket.id);
        if (!existing || Date.now() - existing.lastCursor < 50) return;
        existing.lastCursor = Date.now();
        try {
          const state = await principal(socket);
          if (state.room !== parsed.data.boardId) return;
          if (!(await Membership.exists({ boardId: state.room, userId: state.userId }))) return;
          const room = state.room;
          await authorized(room, (peer) => {
            if (peer.id !== socket.id)
              peer.emit('cursor:update', { ...parsed.data, participant: state.participant });
          });
        } catch {
          socket.disconnect(true);
        }
      })();
    });
    socket.on('disconnect', () => {
      const state = identities.get(socket.id);
      identities.delete(socket.id);
      if (state?.room) presence(state.room);
    });
  });
  return io;
}
