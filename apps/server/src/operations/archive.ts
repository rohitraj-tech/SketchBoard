import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { open } from 'node:fs/promises';
import { mongo, type Connection } from 'mongoose';
import {
  AcceptedOperation,
  AuthSession,
  Board,
  BoardRevision,
  Membership,
  User,
} from '../models/index.js';

// This bounded, application-level archive is for small staging datasets. Raw BSON
// preserves ObjectIds, dates and password hashes hidden by Mongoose projections.
// Sessions are intentionally excluded so a restore cannot revive an old login.
const durable = [User, Board, Membership, BoardRevision, AcceptedOperation];
const names = durable.map((model) => model.collection.name);
const signature = Buffer.from('SKETCHBOARD-BSON-1');
const nonceBytes = 12;
const tagBytes = 16;
const maxPayload = 8 * 1024 * 1024;
const maxArchive = signature.length + nonceBytes + tagBytes + maxPayload;
type Rows = Record<string, mongo.Document[]>;

/** Only fixed operator guidance belongs here. Never include driver errors or data. */
export class ArchiveError extends Error {
  override name = 'ArchiveError';
}

/** Use a dedicated random 256-bit key, independent of the web application's JWT key. */
export function archiveKey(encoded: string | undefined) {
  if (!encoded || !/^[a-f\d]{64}$/i.test(encoded))
    throw new ArchiveError('BACKUP_KEY_HEX must contain a 32-byte random key encoded as hex.');
  return Buffer.from(encoded, 'hex');
}

async function capture(source: Connection) {
  const db = source.db;
  if (!db) throw new ArchiveError('Source database is unavailable.');
  // Refuse a typo in the source database name instead of producing a plausible empty backup.
  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((row) => row.name),
  );
  if (names.some((name) => !existing.has(name)))
    throw new ArchiveError('Missing required source collections.');
  return source.transaction(
    async (session) => {
      // A transaction retry must start with new buffers. Read sequentially on one
      // session so the scene and its accepted operations share a single snapshot.
      const collections: Rows = {};
      let bytes = 0;
      for (const name of names) {
        const rows: mongo.Document[] = [];
        for await (const row of db.collection(name).find({}, { session, batchSize: 100 })) {
          bytes += mongo.BSON.calculateObjectSize(row);
          if (bytes > maxPayload) throw new ArchiveError('Staging backup exceeds the 8 MiB limit.');
          rows.push(row);
        }
        collections[name] = rows;
      }
      const payload = mongo.BSON.serialize({ capturedAt: new Date(), collections });
      if (payload.byteLength > maxPayload)
        throw new ArchiveError('Staging backup exceeds the 8 MiB limit.');
      return payload;
    },
    { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
  );
}

/** Create an exclusive encrypted file. Never write the unencrypted snapshot to disk. */
export async function backupDatabase(source: Connection, filename: string, key: Buffer) {
  const payload = await capture(source);
  const nonce = randomBytes(nonceBytes);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(signature);
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  const file = await open(filename, 'wx', 0o600);
  try {
    await file.writeFile(Buffer.concat([signature, nonce, cipher.getAuthTag(), ciphertext]));
    await file.sync();
  } finally {
    await file.close();
  }
}

async function readArchive(filename: string, key: Buffer) {
  const file = await open(filename, 'r');
  let bytes: Buffer;
  try {
    const stat = await file.stat();
    if (
      !stat.isFile() ||
      stat.size > maxArchive ||
      stat.size <= signature.length + nonceBytes + tagBytes
    )
      throw new ArchiveError('Invalid archive size.');
    // Read only the inspected length, even if another process is still writing.
    // A partial or truncated file will also fail authentication below.
    bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw new ArchiveError('Truncated archive.');
      offset += bytesRead;
    }
  } finally {
    await file.close();
  }
  if (!bytes.subarray(0, signature.length).equals(signature))
    throw new ArchiveError('Unsupported archive version.');
  const tagOffset = signature.length + nonceBytes;
  const dataOffset = tagOffset + tagBytes;
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    bytes.subarray(signature.length, tagOffset),
    { authTagLength: tagBytes },
  );
  decipher.setAAD(signature);
  decipher.setAuthTag(bytes.subarray(tagOffset, dataOffset));
  // final() authenticates the entire ciphertext. Never parse or insert any bytes
  // before verification, including when the key is wrong or the file is truncated.
  let payload: Buffer;
  try {
    payload = Buffer.concat([decipher.update(bytes.subarray(dataOffset)), decipher.final()]);
  } catch {
    throw new ArchiveError('Backup authentication failed.');
  }
  const { capturedAt, collections } = mongo.BSON.deserialize(payload);
  if (
    !(capturedAt instanceof Date) ||
    !collections ||
    Object.keys(collections).length !== names.length ||
    names.some((name) => !Array.isArray(collections[name]))
  )
    throw new ArchiveError('Invalid archive contents.');
  return { capturedAt, rows: collections as Rows };
}

/** Restore into a new, isolated database only. Failed imports may leave empty
 * indexes, but the data transaction prevents a partially restored board. */
export async function restoreDatabase(target: Connection, filename: string, key: Buffer) {
  const db = target.db;
  if (!db || !/^sketchboard_restore_[a-zA-Z0-9_-]+$/.test(db.databaseName))
    throw new ArchiveError('Use a fresh sketchboard_restore_ database.');
  const { capturedAt, rows } = await readArchive(filename, key);
  if ((await db.listCollections({}, { nameOnly: true }).toArray()).length)
    throw new ArchiveError('Restore target is not empty.');
  for (const model of [...durable, AuthSession]) {
    const local = target.model(model.modelName, model.schema, model.collection.name);
    await local.createIndexes();
  }
  await target.transaction(
    async (session) => {
      for (const name of names) {
        const documents = rows[name]!;
        if (documents.length) await db.collection(name).insertMany(documents, { session });
      }
    },
    { writeConcern: { w: 'majority' } },
  );
  return capturedAt;
}
