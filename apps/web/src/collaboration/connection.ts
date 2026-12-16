import { io, type Socket } from 'socket.io-client';
import type {
  BoardOperation,
  BoardSnapshot,
  ClientToServerEvents,
  ServerToClientEvents,
  CommittedOperation,
  Participant,
  CursorUpdate,
} from '@sketchboard/shared';
import type { Scene, Shape } from '../engine/scene';
import { api } from '../dashboard/api';
import { openRecovery, loadRecovery, saveRecovery, type RecoveryState } from './storage';

type View = {
  scene: Scene;
  status: string;
  role: string;
  pending: number;
  conflicts: RecoveryState['conflicts'];
  participants: Participant[];
  cursors: CursorUpdate[];
  ready: boolean;
};
function apply(snapshot: BoardSnapshot, change: CommittedOperation): BoardSnapshot {
  const op = change.operation,
    elements = snapshot.elements.filter((e) => e.id !== op.elementId);
  if (op.kind === 'put' && op.element) {
    const index = snapshot.elements.findIndex((e) => e.id === op.elementId);
    if (index < 0) elements.push(op.element);
    else elements.splice(index, 0, op.element);
  }
  return {
    ...snapshot,
    sequence: change.sequence,
    elements,
    versions: { ...snapshot.versions, [op.elementId]: change.elementVersion },
  };
}
/** One connection owns its durable queue and listeners. Snapshot arrives before replay, and a
 * lost ack is retried with the same operation ID so the server can deduplicate it. */
export class Collaboration {
  private socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  private state: RecoveryState;
  private view: View;
  private listeners = new Set<() => void>();
  private chain = Promise.resolve();
  private inflight = false;
  private connected = false;
  // A room subscription starts before the snapshot read completes. Keep a constant-size
  // lower bound on acceptable snapshots instead of queuing potentially large payloads.
  private minimumSequence = 0;
  private awaitingSnapshot = false;
  private disposed = false;
  private inverses = new Map<string, Shape | undefined>();
  private sceneVersions = new WeakMap<Scene, Record<string, number>>();
  private undoStack: { before: Shape | undefined; operation: BoardOperation; version: number }[] =
    [];
  private offline = () => {
    this.socket.disconnect();
    this.update({ status: 'Offline — edits queued', ready: !!this.state.snapshot });
  };
  private online = () => {
    if (!this.disposed) this.socket.connect();
  };
  private constructor(
    private db: IDBDatabase,
    state: RecoveryState,
    private boardId: string,
  ) {
    this.state = state;
    this.view = {
      scene: { version: 1, elements: [] },
      status: 'Connecting',
      role: state.snapshot?.role ?? 'viewer',
      pending: state.pending.length,
      conflicts: state.conflicts,
      participants: [],
      cursors: [],
      ready: !!state.snapshot,
    };
    this.socket = io({
      autoConnect: false,
      withCredentials: true,
      reconnection: true,
      transports: ['websocket'],
    });
    this.socket.on('connect', () => {
      this.connected = true;
      this.awaitingSnapshot = true;
      this.inflight = false;
      this.update({ status: 'Synchronizing', ready: false });
      this.socket.emit('board:join', { boardId });
    });
    const refresh = () =>
      void api('/auth/refresh', 'POST', {})
        .then(() => {
          if (!this.disposed) this.socket.connect();
        })
        .catch(() => this.update({ status: 'Sign in again to reconnect' }));
    this.socket.on('disconnect', (reason) => {
      this.connected = false;
      this.inflight = false;
      this.update({
        status: 'Offline — edits queued',
        participants: [],
        cursors: [],
        ready: !!this.state.snapshot,
      });
      if (reason === 'io server disconnect') refresh();
    });
    this.socket.on('connect_error', (error) => {
      this.update({ status: 'Disconnected — retrying', ready: !!this.state.snapshot });
      if (error.message === 'Authentication required') refresh();
    });
    this.socket.on('presence:update', (event) => {
      if (event.boardId !== boardId) return;
      const present = new Set(event.participants.map((participant) => participant.id));
      // Discard departed cursors as well as hiding them: a later rejoin must not revive
      // an old position, and repeated transient participants must not grow memory forever.
      this.update({
        participants: event.participants,
        cursors: this.view.cursors.filter((cursor) =>
          cursor.participant ? present.has(cursor.participant.id) : false,
        ),
      });
    });
    this.socket.on('cursor:update', (cursor) => {
      if (cursor.boardId !== boardId || !cursor.participant) return;
      this.update({
        cursors: [
          ...this.view.cursors.filter((c) => c.participant?.id !== cursor.participant?.id),
          cursor,
        ],
      });
    });
    this.socket.on('board:snapshot', (snapshot) => {
      if (snapshot.boardId !== boardId) return;
      const connectionId = this.socket.id;
      this.enqueue(async () => {
        if (this.disposed || !this.connected || this.socket.id !== connectionId) return;
        this.awaitingSnapshot = false;
        if (
          snapshot.sequence < Math.max(this.minimumSequence, this.state.snapshot?.sequence ?? 0)
        ) {
          this.resync();
          return;
        }
        this.state = { ...this.state, snapshot };
        await this.persist();
        // A reconnect while IndexedDB was writing needs its own authoritative snapshot.
        // Never drain the queue using a previous connection's snapshot.
        if (this.disposed || !this.connected || this.socket.id !== connectionId) return;
        this.inflight = false;
        this.update({ status: 'Connected', role: snapshot.role, ready: true });
        this.publish();
        this.flush();
      });
    });
    this.socket.on('board:operation', (event) => {
      if (event.operation.boardId !== boardId) return;
      this.enqueue(async () => {
        await this.receive(event);
      });
    });
    this.socket.on('board:ack', (event) => {
      if (event.operation.boardId !== boardId) return;
      this.enqueue(async () => {
        const current = this.state.pending[0];
        if (!current || current.operationId !== event.operation.operationId) return;
        if (!(await this.receive(event))) return;
        if (this.inverses.has(current.operationId)) {
          this.undoStack.push({
            before: this.inverses.get(current.operationId),
            operation: current,
            version: event.elementVersion,
          });
          this.inverses.delete(current.operationId);
        }
        this.state = { ...this.state, pending: this.state.pending.slice(1) };
        await this.persist();
        this.inflight = false;
        this.publish();
        this.flush();
      });
    });
    this.socket.on('board:conflict', (event) => {
      if (event.operation.boardId !== boardId) return;
      this.enqueue(async () => {
        const current = this.state.pending[0];
        if (!current || current.operationId !== event.operation.operationId) {
          this.update({ status: event.reason, ready: false });
          return;
        }
        this.inverses.delete(current.operationId);
        this.state = {
          ...this.state,
          pending: this.state.pending.slice(1),
          conflicts: [...this.state.conflicts, { operation: current, reason: event.reason }],
        };
        await this.persist();
        this.inflight = false;
        this.publish();
        this.resync();
      });
    });
    window.addEventListener('offline', this.offline);
    window.addEventListener('online', this.online);
    this.publish();
    this.socket.connect();
  }
  static async open(boardId: string, userId: string) {
    const db = await openRecovery();
    try {
      return new Collaboration(db, await loadRecovery(db, userId + ':' + boardId), boardId);
    } catch (error) {
      db.close();
      throw error;
    }
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  read = () => this.view;
  private update(patch: Partial<View>) {
    this.view = { ...this.view, ...patch };
    for (const listener of this.listeners) listener();
  }
  private enqueue(task: () => Promise<void>) {
    this.chain = this.chain.then(task).catch((error) => {
      this.inflight = false;
      this.update({ status: 'Recovery error: ' + String(error), ready: false });
    });
  }
  private persist() {
    return saveRecovery(this.db, this.state);
  }
  private publish() {
    const base = this.state.snapshot;
    if (!base) {
      this.update({ pending: this.state.pending.length, conflicts: this.state.conflicts });
      return;
    }
    let optimistic = base;
    for (const operation of this.state.pending)
      optimistic = apply(optimistic, {
        operation,
        sequence: optimistic.sequence,
        elementVersion: (optimistic.versions[operation.elementId] ?? 0) + 1,
      });
    const scene: Scene = { version: 1, elements: optimistic.elements as Shape[] };
    this.sceneVersions.set(scene, { ...optimistic.versions });
    this.update({
      scene,
      pending: this.state.pending.length,
      conflicts: this.state.conflicts,
      role: base.role,
    });
  }
  private resync() {
    if (this.awaitingSnapshot || !this.connected || this.disposed) return;
    this.awaitingSnapshot = true;
    this.update({ status: 'Resynchronizing', ready: false });
    this.socket.emit('board:resync', { boardId: this.boardId });
  }
  private async receive(event: CommittedOperation) {
    const base = this.state.snapshot;
    // A newer broadcast may precede the very first snapshot or race a reconnect.
    // The snapshot must cover it before pending edits can safely resume.
    this.minimumSequence = Math.max(this.minimumSequence, event.sequence);
    if (!base || this.awaitingSnapshot) return false;
    if (event.sequence <= base.sequence) return true;
    if (event.sequence !== base.sequence + 1) {
      this.resync();
      return false;
    }
    this.state = { ...this.state, snapshot: apply(base, event) };
    await this.persist();
    this.publish();
    return true;
  }
  private flush() {
    if (!this.connected || this.inflight || !this.view.ready) return;
    const op = this.state.pending[0];
    if (!op) return;
    this.inflight = true;
    this.socket.emit('board:operation', op);
  }
  /** Persist the intended mutation before emitting. The pending queue survives browser reload and network loss. */
  submit(scene: Scene, base: Scene = this.view.scene) {
    const capturedVersions = this.sceneVersions.get(base);
    this.enqueue(async () => {
      if (!this.state.snapshot || this.view.role === 'viewer')
        throw Error('This board is read-only.');
      if (!capturedVersions) throw Error('Gesture baseline is unavailable. Retry the edit.');
      const previous = base.elements;
      const ids = new Set([...previous.map((s) => s.id), ...scene.elements.map((s) => s.id)]);
      // Compare with versions captured at pointer-down, not a newer broadcast received mid-gesture.
      const versions = { ...capturedVersions };
      const next: BoardOperation[] = [];
      for (const id of ids) {
        const a = previous.find((s) => s.id === id),
          b = scene.elements.find((s) => s.id === id);
        if (JSON.stringify(a) === JSON.stringify(b)) continue;
        next.push({
          operationId: crypto.randomUUID(),
          boardId: this.boardId,
          elementId: id,
          expectedVersion: versions[id] ?? 0,
          kind: b ? 'put' : 'delete',
          ...(b ? { element: b as unknown as Record<string, unknown> } : {}),
        });
        this.inverses.set(next.at(-1)!.operationId, a);
        versions[id] = (versions[id] ?? 0) + 1;
      }
      if (!next.length) return;
      this.state = { ...this.state, pending: [...this.state.pending, ...next] };
      await this.persist();
      this.publish();
      this.flush();
    });
  }
  /** Undo is a fresh conditional operation; concurrent edits fail validation and remain reviewable. */
  undo() {
    this.enqueue(async () => {
      if (this.state.pending.length) return;
      const previous = this.undoStack.pop();
      if (!previous) return;
      const operation: BoardOperation = {
        operationId: crypto.randomUUID(),
        boardId: this.boardId,
        elementId: previous.operation.elementId,
        expectedVersion: previous.version,
        kind: previous.before ? 'put' : 'delete',
        ...(previous.before
          ? { element: previous.before as unknown as Record<string, unknown> }
          : {}),
      };
      this.state = { ...this.state, pending: [...this.state.pending, operation] };
      await this.persist();
      this.publish();
      this.flush();
    });
  }
  cursor(x: number, y: number) {
    if (this.connected && this.view.ready)
      this.socket.emit('cursor:update', { boardId: this.boardId, x, y });
  }
  discard(operationId: string) {
    this.enqueue(async () => {
      this.state = {
        ...this.state,
        conflicts: this.state.conflicts.filter((c) => c.operation.operationId !== operationId),
      };
      await this.persist();
      this.publish();
    });
  }
  close() {
    this.disposed = true;
    window.removeEventListener('offline', this.offline);
    window.removeEventListener('online', this.online);
    this.socket.emit('board:leave', { boardId: this.boardId });
    this.socket.removeAllListeners();
    this.socket.disconnect();
    void this.chain.finally(() => this.db.close());
  }
}
