import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  AcceptedOperation,
  Board,
  BoardRevision,
  Membership,
  Types,
  User,
} from '../models/index.js';
import { authenticate } from '../middleware/security.js';
import { listBoards } from '../services/boardService.js';

const router = Router();
router.use(authenticate);
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const title = z.string().trim().min(1).max(200);
const titleBody = z.object({ title }).strict(),
  shareBody = z
    .object({
      email: z
        .string()
        .trim()
        .email()
        .max(320)
        .transform((x) => x.toLowerCase()),
      role: z.enum(['editor', 'viewer']),
    })
    .strict();
const absent = (res: import('express').Response) =>
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Board not found.', requestId: res.locals.requestId },
  });
const emptyScene = { version: 1, elements: [] };
/** Authorization is always derived from server-stored membership, never from the request body. */
async function membership(boardId: string, userId: string) {
  return Membership.findOne({ boardId, userId }).lean();
}
router.get('/', async (req, res) => res.json(await listBoards(res.locals.userId, req.query)));
router.post('/', async (req, res) => {
  const { title } = titleBody.parse(req.body),
    userId = new Types.ObjectId(res.locals.userId),
    session = await mongoose.startSession();
  let boardId = '';
  try {
    await session.withTransaction(async () => {
      const [board] = await Board.create([{ title, ownerId: userId, scene: emptyScene }], {
        session,
      });
      if (!board) throw Error('Board creation failed');
      boardId = String(board._id);
      await Membership.create([{ boardId: board._id, userId, role: 'owner' }], { session });
    });
  } finally {
    await session.endSession();
  }
  res.status(201).json({ id: boardId, title });
});
router.get('/:id', async (req, res) => {
  const boardId = id.parse(req.params.id),
    member = await membership(boardId, res.locals.userId);
  if (!member) return absent(res);
  const board = await Board.findById(boardId).select('title ownerId scene revision').lean();
  if (!board) return absent(res);
  res.json({
    id: String(board._id),
    title: board.title,
    ownerId: String(board.ownerId),
    scene: board.scene,
    revision: board.revision,
    role: member.role,
  });
});
router.patch('/:id', async (req, res) => {
  const boardId = id.parse(req.params.id),
    { title } = titleBody.parse(req.body);
  const session = await mongoose.startSession();
  let updated = false;
  try {
    await session.withTransaction(async () => {
      // Touch membership inside the transaction so concurrent role changes conflict and retry.
      const allowed = await Membership.findOneAndUpdate(
        { boardId, userId: res.locals.userId, role: { $in: ['owner', 'editor'] } },
        { $inc: { authVersion: 1 } },
        { session, returnDocument: 'after' },
      );
      if (!allowed) return;
      const board = await Board.findByIdAndUpdate(
        boardId,
        { $set: { title } },
        { session, returnDocument: 'after', runValidators: true },
      );
      updated = !!board;
    });
  } finally {
    await session.endSession();
  }
  if (!updated) return absent(res);
  res.json({ id: boardId, title });
});
router.post('/:id/duplicate', async (req, res) => {
  const boardId = id.parse(req.params.id);
  z.object({}).strict().parse(req.body);
  const member = await membership(boardId, res.locals.userId);
  if (!member) return absent(res);
  const source = await Board.findById(boardId).lean();
  if (!source) return absent(res);
  const userId = new Types.ObjectId(res.locals.userId),
    session = await mongoose.startSession();
  let newId = '';
  try {
    await session.withTransaction(async () => {
      const [copy] = await Board.create(
        [{ title: (source.title + ' copy').slice(0, 200), ownerId: userId, scene: source.scene }],
        { session },
      );
      if (!copy) throw Error('Board duplication failed');
      newId = String(copy._id);
      await Membership.create([{ boardId: copy._id, userId, role: 'owner' }], { session });
    });
  } finally {
    await session.endSession();
  }
  res.status(201).json({ id: newId });
});
router.post('/:id/share', async (req, res) => {
  const boardId = id.parse(req.params.id),
    body = shareBody.parse(req.body),
    userId = res.locals.userId;
  const member = await membership(boardId, userId);
  if (member?.role !== 'owner') return absent(res);
  const recipient = await User.findOne({ email: body.email }).select('_id').lean();
  if (!recipient)
    return res.status(404).json({
      error: {
        code: 'USER_NOT_FOUND',
        message: 'User not found.',
        requestId: res.locals.requestId,
      },
    });
  if (String(recipient._id) === userId)
    return res.status(400).json({
      error: {
        code: 'INVALID_SHARE',
        message: 'The owner role cannot be changed.',
        requestId: res.locals.requestId,
      },
    });
  const session = await mongoose.startSession();
  let shared = false;
  try {
    await session.withTransaction(async () => {
      // Writing the board serializes sharing with deletion and prevents orphan memberships.
      const board = await Board.updateOne(
        { _id: boardId, ownerId: userId },
        { $inc: { accessVersion: 1 } },
        { session },
      );
      if (!board.matchedCount) return;
      await Membership.updateOne(
        { boardId, userId: recipient._id },
        { $set: { role: body.role }, $inc: { authVersion: 1 } },
        { upsert: true, runValidators: true, session },
      );
      shared = true;
    });
  } finally {
    await session.endSession();
  }
  if (!shared) return absent(res);
  res.json({ ok: true });
});
router.delete('/:id', async (req, res) => {
  const boardId = id.parse(req.params.id);
  z.object({}).strict().parse(req.body);
  const userId = res.locals.userId;
  const session = await mongoose.startSession();
  let removed = false;
  try {
    await session.withTransaction(async () => {
      // Match owner directly as well as membership, preventing a forged or stale role from deleting.
      const member = await Membership.exists({ boardId, userId, role: 'owner' }).session(session);
      if (!member) return;
      const result = await Board.deleteOne({ _id: boardId, ownerId: userId }, { session });
      if (!result.deletedCount) return;
      await Membership.deleteMany({ boardId }, { session });
      await BoardRevision.deleteMany({ boardId }, { session });
      await AcceptedOperation.deleteMany({ boardId }, { session });
      removed = true;
    });
  } finally {
    await session.endSession();
  }
  if (!removed) return absent(res);
  res.json({ ok: true });
});
export default router;
