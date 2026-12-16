import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BoardSnapshot, CommittedOperation } from '@sketchboard/shared';
import { Collaboration } from './connection';

// Drive the actual client listeners in a fixed order. Network timing alone cannot
// guarantee that a broadcast overtakes MongoDB's initial snapshot read.
const transport = vi.hoisted(() => ({
  connectionId: 0,
  handlers: new Map<string, (payload?: unknown) => void>(),
  emit: vi.fn(),
  save: vi.fn(async () => {}),
}));
vi.mock('socket.io-client', () => ({
  io: () => ({
    get id() {
      return String(transport.connectionId);
    },
    on: (name: string, listener: () => void) => transport.handlers.set(name, listener),
    emit: transport.emit,
    connect: () => {
      transport.connectionId++;
      transport.handlers.get('connect')!();
    },
    disconnect: () => {},
    removeAllListeners: () => transport.handlers.clear(),
  }),
}));
vi.mock('./storage', () => ({
  openRecovery: async () => ({ close: () => {} }),
  loadRecovery: async () => ({ snapshot: null, pending: [], conflicts: [] }),
  saveRecovery: transport.save,
}));

const boardId = 'shared';
const element = { id: 'rect', kind: 'rectangle', start: { x: 0, y: 0 }, end: { x: 8, y: 9 } };
const change: CommittedOperation = {
  sequence: 1,
  elementVersion: 1,
  operation: {
    boardId,
    operationId: 'first',
    elementId: element.id,
    expectedVersion: 0,
    kind: 'put',
    element,
  },
};
const initial: BoardSnapshot = { boardId, sequence: 0, role: 'editor', elements: [], versions: {} };
const current = { ...initial, sequence: 1, elements: [element], versions: { rect: 1 } };
let client: Collaboration;
beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget());
  vi.clearAllMocks();
  client = await Collaboration.open(boardId, 'alice');
});
afterEach(() => {
  client.close();
  vi.unstubAllGlobals();
});

it('requests a fresh snapshot if a commit overtakes an older first snapshot', async () => {
  transport.handlers.get('board:operation')!(change);
  transport.handlers.get('board:snapshot')!(initial);
  await vi.waitFor(() => expect(transport.emit).toHaveBeenCalledWith('board:resync', { boardId }));
  expect(client.read().ready).toBe(false);
  expect(transport.save).not.toHaveBeenCalled();
  transport.handlers.get('board:snapshot')!(current);
  await vi.waitFor(() => expect(client.read().ready).toBe(true));
  expect(client.read().scene.elements).toEqual([element]);
});

it('accepts a snapshot covering an early duplicate without extra round trips', async () => {
  transport.handlers.get('board:operation')!(change);
  transport.handlers.get('board:operation')!(change);
  transport.handlers.get('board:snapshot')!(current);
  await vi.waitFor(() => expect(client.read().ready).toBe(true));
  expect(client.read().scene.elements).toEqual([element]);
  expect(transport.emit).toHaveBeenCalledTimes(1);
});

it('keeps a reconnect paused when an old IndexedDB write finishes late', async () => {
  let finish!: () => void;
  const pendingWrite = new Promise<void>((resolve) => {
    finish = resolve;
  });
  transport.save.mockImplementationOnce(() => pendingWrite);
  transport.handlers.get('board:snapshot')!(initial);
  await vi.waitFor(() => expect(transport.save).toHaveBeenCalledOnce());
  transport.handlers.get('disconnect')!('transport close');
  window.dispatchEvent(new Event('online'));
  finish();
  // An early operation and a stale snapshot put a barrier behind the delayed
  // write. None of them should make the new connection ready for edits.
  const readyStates: boolean[] = [];
  client.subscribe(() => readyStates.push(client.read().ready));
  transport.handlers.get('board:operation')!(change);
  transport.handlers.get('board:snapshot')!(initial);
  await vi.waitFor(() => expect(transport.emit).toHaveBeenCalledWith('board:resync', { boardId }));
  expect(readyStates).not.toContain(true);
  transport.handlers.get('board:snapshot')!(current);
  await vi.waitFor(() => expect(client.read().ready).toBe(true));
  expect(client.read().scene.elements).toEqual([element]);
});

it('coalesces sequence gaps and refuses an intermediate snapshot during recovery', async () => {
  transport.handlers.get('board:snapshot')!(initial);
  await vi.waitFor(() => expect(client.read().ready).toBe(true));
  transport.handlers.get('board:operation')!({ ...change, sequence: 2 });
  transport.handlers.get('board:operation')!({ ...change, sequence: 3 });
  transport.handlers.get('board:snapshot')!({ ...current, sequence: 2 });
  transport.handlers.get('board:snapshot')!({ ...current, sequence: 3 });
  await vi.waitFor(() => expect(client.read().scene.elements).toEqual([element]));
  expect(transport.save).toHaveBeenCalledTimes(2);
  expect(transport.emit.mock.calls.map(([event]) => event)).toEqual([
    'board:join',
    'board:resync',
    'board:resync',
  ]);
});
