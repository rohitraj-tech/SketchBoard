import mongoose from 'mongoose';
import { AcceptedOperation, Board, Membership } from '../models/index.js';
import type { BoardOperation, CommittedOperation } from '@sketchboard/shared';

export class OperationConflict extends Error {
  constructor(
    message: string,
    readonly currentVersion?: number,
  ) {
    super(message);
  }
}

/** Apply, sequence, and record a single element mutation in one replica-set transaction.
 * Snapshot isolation plus the board write serializes sequence numbers; Mongo retries write conflicts.
 * No acknowledgement or broadcast is emitted until withTransaction resolves successfully. */
export async function acceptOperation(
  operation: BoardOperation,
  actorId: string,
): Promise<{ committed: CommittedOperation; duplicate: boolean }> {
  const session = await mongoose.startSession();
  try {
    let result: { committed: CommittedOperation; duplicate: boolean } | undefined;
    await session.withTransaction(async () => {
      const allowed = await Membership.findOneAndUpdate(
        { boardId: operation.boardId, userId: actorId, role: { $in: ['owner', 'editor'] } },
        { $inc: { authVersion: 1 } },
        { session, returnDocument: 'after' },
      );
      if (!allowed) throw new OperationConflict('Permission denied.');
      const previous = await AcceptedOperation.findOne({
        boardId: operation.boardId,
        operationId: operation.operationId,
      })
        .session(session)
        .lean();
      if (previous) {
        const recorded = previous.payload as CommittedOperation;
        if (
          String(previous.actorId) !== actorId ||
          JSON.stringify(recorded.operation) !== JSON.stringify(operation)
        )
          throw new OperationConflict('Operation ID was already used for a different change.');
        result = { committed: recorded, duplicate: true };
        return;
      }
      const board = await Board.findById(operation.boardId).session(session);
      if (!board) throw new OperationConflict('Board no longer exists.');
      const scene = board.scene as { version: number; elements: Record<string, unknown>[] };
      if (!scene || scene.version !== 1 || !Array.isArray(scene.elements))
        throw new OperationConflict('Board scene is incompatible.');
      const versions = (board.elementVersions ?? {}) as Record<string, number>,
        version = versions[operation.elementId] ?? 0;
      if (!Object.hasOwn(versions, operation.elementId) && Object.keys(versions).length >= 25000)
        throw new OperationConflict('Board version history limit reached.');
      if (version !== operation.expectedVersion)
        throw new OperationConflict('The element changed on another client.', version);
      const index = scene.elements.findIndex((e) => e.id === operation.elementId);
      if (operation.kind === 'delete' && index < 0)
        throw new OperationConflict('The element no longer exists.', version);
      const elements = [...scene.elements];
      if (operation.kind === 'delete') elements.splice(index, 1);
      else if (operation.element) {
        if (index < 0) elements.push(operation.element);
        else elements[index] = operation.element;
      }
      if (elements.length > 25000)
        throw new OperationConflict('Board element limit reached.', version);
      const sequence = board.revision + 1,
        elementVersion = version + 1;
      const committed: CommittedOperation = { operation, sequence, elementVersion };
      board.scene = { version: 1, elements };
      board.markModified('scene');
      board.elementVersions = { ...versions, [operation.elementId]: elementVersion };
      board.markModified('elementVersions');
      board.revision = sequence;
      await board.save({ session });
      await AcceptedOperation.create(
        [
          {
            boardId: board._id,
            operationId: operation.operationId,
            sequence,
            actorId,
            payload: committed,
          },
        ],
        { session },
      );
      result = { committed, duplicate: false };
    });
    if (!result) throw Error('Transaction completed without an operation result.');
    return result;
  } finally {
    await session.endSession();
  }
}
