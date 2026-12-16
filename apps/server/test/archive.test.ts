import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, unlink, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  AuthSession,
  Board,
  User,
  Membership,
  AcceptedOperation,
  BoardRevision,
} from '../src/models/index.js';
import { archiveKey, backupDatabase, restoreDatabase } from '../src/operations/archive.js';
import { acceptOperation } from '../src/realtime/operations.js';
import { hashPassword, verifyPassword } from '../src/middleware/security.js';

it('rejects missing and malformed archive keys', () => {
  expect(() => archiveKey(undefined)).toThrow('BACKUP_KEY_HEX');
  expect(() => archiveKey('z'.repeat(64))).toThrow('BACKUP_KEY_HEX');
});

it('restores an encrypted snapshot into an empty database with working roles, indexes and replay', async () => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const directory = await mkdtemp(path.join(tmpdir(), 'sketchboard-drill-'));
  const archive = path.join(directory, 'snapshot.sbdb');
  const damaged = path.join(directory, 'tampered.sbdb');
  const key = randomBytes(32);
  const source = mongo.getUri('sketchboard_source');
  const target = mongo.getUri('sketchboard_restore_drill');
  const command = fileURLToPath(new URL('../src/operations/archiveCommand.ts', import.meta.url));
  // Run the operator entry point in a separate process with test-only keys.
  const run = (mode: string) =>
    promisify(execFile)(process.execPath, ['--import', 'tsx', command, mode, archive], {
      windowsHide: true,
      env: {
        ...process.env,
        BACKUP_SOURCE_URI: source,
        RESTORE_TARGET_URI: target,
        BACKUP_KEY_HEX: key.toString('hex'),
      },
    });
  try {
    await connectDatabase(source);
    for (const model of [User, Board, Membership, BoardRevision, AcceptedOperation, AuthSession])
      await model.createIndexes();
    const password = randomUUID();
    const owner = await User.create({
      email: 'owner@recovery.test',
      displayName: 'Owner',
      passwordHash: await hashPassword(password),
    });
    const viewer = await User.create({ email: 'viewer@recovery.test', displayName: 'Viewer' });
    const board = await Board.create({
      title: 'Encrypted test board',
      ownerId: owner._id,
      scene: { version: 1, elements: [] },
    });
    const boardId = String(board._id);
    await Membership.create([
      { userId: owner._id, role: 'owner', boardId },
      { userId: viewer._id, role: 'viewer', boardId },
    ]);
    await BoardRevision.create({ boardId, sequence: 0, scene: board.scene, createdBy: owner._id });
    await AuthSession.create({
      userId: owner._id,
      tokenHash: randomUUID(),
      expiresAt: new Date(Date.now() + 60000),
    });
    const operation = {
      boardId,
      operationId: randomUUID(),
      kind: 'put' as const,
      expectedVersion: 0,
      elementId: 'box',
      element: { id: 'box', kind: 'rectangle', start: { x: 1, y: 1 }, end: { x: 20, y: 20 } },
    };
    await acceptOperation(operation, String(owner._id));
    expect((await run('backup')).stdout).toContain('database_backup_completed');
    await expect(backupDatabase(mongoose.connection, archive, key)).rejects.toMatchObject({
      code: 'EEXIST',
    });
    await expect(restoreDatabase(mongoose.connection, archive, key)).rejects.toThrow(
      'sketchboard_restore_',
    );
    await Board.updateOne({ _id: boardId }, { title: 'Later change' });
    await disconnectDatabase();

    const bytes = await readFile(archive);
    expect(bytes.includes(Buffer.from(board.title))).toBe(false);
    bytes[bytes.length - 1] = bytes.at(-1)! ^ 1;
    await writeFile(damaged, bytes);
    const isolated = await mongoose
      .createConnection(target, { autoCreate: false, autoIndex: false })
      .asPromise();
    try {
      await expect(restoreDatabase(isolated, damaged, key)).rejects.toThrow(
        'authentication failed',
      );
      await expect(restoreDatabase(isolated, archive, randomBytes(32))).rejects.toThrow(
        'authentication failed',
      );
      expect(await isolated.db!.listCollections().toArray()).toHaveLength(0);
    } finally {
      await isolated.close();
    }

    const started = performance.now();
    expect((await run('restore')).stdout).toContain('database_restore_completed');
    console.info(
      'Synthetic restore including CLI startup (ms)',
      Math.round(performance.now() - started),
    );
    await connectDatabase(target);
    await expect(restoreDatabase(mongoose.connection, archive, key)).rejects.toThrow('not empty');
    expect(await AuthSession.countDocuments()).toBe(0);
    const restored = await User.findById(owner._id).select('+passwordHash');
    expect(await verifyPassword(password, restored!.passwordHash!)).toBe(true);
    expect(await BoardRevision.countDocuments({ boardId })).toBe(1);
    expect(await Board.findById(boardId).lean()).toMatchObject({
      title: board.title,
      revision: 1,
      scene: { elements: [operation.element] },
    });
    expect((await acceptOperation(operation, String(owner._id))).duplicate).toBe(true);
    const next = { ...operation, operationId: randomUUID(), expectedVersion: 1 };
    await expect(acceptOperation(next, String(viewer._id))).rejects.toThrow('Permission denied');
    expect((await acceptOperation(next, String(owner._id))).committed.sequence).toBe(2);
    await expect(
      Membership.create({ userId: owner._id, role: 'viewer', boardId }),
    ).rejects.toMatchObject({ code: 11000 });
  } finally {
    await disconnectDatabase();
    await mongo.stop();
    for (const file of [archive, damaged])
      await unlink(file).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    await rmdir(directory);
  }
}, 120000);
