import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  AcceptedOperation,
  Board,
  BoardRevision,
  Membership,
  Types,
  User,
} from '../src/models/index.js';
import { listBoards } from '../src/services/boardService.js';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { acceptOperation } from '../src/realtime/operations.js';

let mongo: MongoMemoryReplSet;
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(mongo.getUri());
  // Production index creation is a deliberate deployment step, not a side effect of connecting.
  await Promise.all(
    [User, Board, Membership, BoardRevision, AcceptedOperation].map((model) =>
      model.createIndexes(),
    ),
  );
}, 120000);
afterAll(async () => {
  await disconnectDatabase();
  if (mongo) await mongo.stop();
}, 30000);

describe('MongoDB data boundaries', () => {
  it('serializes independent concurrent edits and rejects a stale edit without partial writes', async () => {
    const user = new Types.ObjectId();
    const board = await Board.create({
      title: 'Concurrent edits',
      ownerId: user,
      scene: { version: 1, elements: [] },
    });
    await Membership.create({ boardId: board._id, userId: user, role: 'owner' });
    const operation = (elementId: string) => ({
      operationId: crypto.randomUUID(),
      boardId: String(board._id),
      elementId,
      expectedVersion: 0,
      kind: 'put' as const,
      element: { id: elementId, kind: 'rectangle', start: { x: 0, y: 0 }, end: { x: 10, y: 10 } },
    });
    const one = operation('one'),
      two = operation('two');
    const accepted = await Promise.all([
      acceptOperation(one, String(user)),
      acceptOperation(two, String(user)),
    ]);
    expect(accepted.map((item) => item.committed.sequence).sort()).toEqual([1, 2]);
    await expect(
      acceptOperation({ ...one, operationId: crypto.randomUUID() }, String(user)),
    ).rejects.toMatchObject({ currentVersion: 1 });
    const snapshot = await Board.findById(board._id).lean();
    expect(snapshot?.revision).toBe(2);
    expect(snapshot?.scene.elements).toHaveLength(2);
    expect(await AcceptedOperation.countDocuments({ boardId: board._id })).toBe(2);
  });
  it('rolls back the scene and revision when accepted-operation insertion fails', async () => {
    const user = new Types.ObjectId(),
      board = await Board.create({
        title: 'Atomic failure',
        ownerId: user,
        scene: { version: 1, elements: [] },
      });
    await Membership.create({ boardId: board._id, userId: user, role: 'owner' });
    await AcceptedOperation.create({
      boardId: board._id,
      operationId: 'existing',
      sequence: 1,
      actorId: user,
      payload: {},
    });
    await expect(
      acceptOperation(
        {
          operationId: crypto.randomUUID(),
          boardId: String(board._id),
          elementId: 'new-element',
          expectedVersion: 0,
          kind: 'put',
          element: {
            id: 'new-element',
            kind: 'rectangle',
            start: { x: 0, y: 0 },
            end: { x: 10, y: 10 },
          },
        },
        String(user),
      ),
    ).rejects.toMatchObject({ code: 11000 });
    const after = await Board.findById(board._id).lean();
    expect(after?.revision).toBe(0);
    expect(after?.scene.elements).toEqual([]);
    expect(await AcceptedOperation.countDocuments({ boardId: board._id })).toBe(1);
  });
  it('reports readiness when connected', async () => {
    const response = await request(createApp()).get('/ready');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ready', database: 'connected' });
  });
  it('enforces uniqueness and ordered membership pagination', async () => {
    const user = await User.create({ email: 'Owner@Example.org', displayName: 'Owner' });
    await expect(
      User.create({ email: 'owner@example.org', displayName: 'Other' }),
    ).rejects.toMatchObject({ code: 11000 });
    const other = await User.create({ email: 'other@example.org', displayName: 'Other' });
    const boards = await Board.create(
      Array.from({ length: 3 }, (_, i) => ({
        title: 'Board ' + i,
        ownerId: user._id,
        scene: { version: 1, elements: [] },
      })),
    );
    for (const b of boards)
      await Membership.create({ boardId: b._id, userId: user._id, role: 'owner' });
    await expect(
      Membership.create({ boardId: boards[0]!._id, userId: user._id, role: 'owner' }),
    ).rejects.toMatchObject({ code: 11000 });
    const first = await listBoards(String(user._id), { limit: '2' });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    expect(first.items[0]).not.toHaveProperty('scene');
    const second = await listBoards(String(user._id), { limit: '2', before: first.nextCursor });
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map((b) => b.id)).size).toBe(3);
    expect((await listBoards(String(other._id), {})).items).toHaveLength(0);
    await expect(listBoards(String(user._id), { limit: '101' })).rejects.toThrow();
    await expect(listBoards(String(user._id), { before: 'bad' })).rejects.toThrow();
  });
  it('enforces per-board operation and revision uniqueness and rolls back transaction failures', async () => {
    const user = new Types.ObjectId();
    const board = await Board.create({
      title: 'Transactions',
      ownerId: user,
      scene: { elements: [] },
    });
    const op = {
      boardId: board._id,
      operationId: 'client-1',
      sequence: 1,
      actorId: user,
      payload: { type: 'test' },
    };
    await AcceptedOperation.create(op);
    await expect(AcceptedOperation.create({ ...op, sequence: 2 })).rejects.toMatchObject({
      code: 11000,
    });
    await expect(AcceptedOperation.create({ ...op, operationId: 'other' })).rejects.toMatchObject({
      code: 11000,
    });
    await BoardRevision.create({
      boardId: board._id,
      sequence: 0,
      scene: { elements: [] },
      createdBy: user,
    });
    await expect(
      BoardRevision.create({ boardId: board._id, sequence: 0, scene: {}, createdBy: user }),
    ).rejects.toMatchObject({ code: 11000 });
    const session = await mongoose.startSession();
    try {
      await expect(
        session.withTransaction(async () => {
          await Board.updateOne({ _id: board._id }, { $set: { revision: 1 } }, { session });
          await AcceptedOperation.create([{ ...op, operationId: 'new', sequence: 2 }], { session });
          throw Error('Injected failure');
        }),
      ).rejects.toThrow('Injected failure');
    } finally {
      await session.endSession();
    }
    expect((await Board.findById(board._id).lean())?.revision).toBe(0);
    expect(await AcceptedOperation.countDocuments({ boardId: board._id })).toBe(1);
  });
});
