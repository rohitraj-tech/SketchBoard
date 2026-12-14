import { Schema, model, Types } from 'mongoose';

// IDs are references rather than embedded users: membership revocation and user updates remain atomic.
const userSchema = new Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 320 },
    displayName: { type: String, required: true, trim: true, maxlength: 100 },
    passwordHash: { type: String, select: false },
  },
  { timestamps: true, versionKey: false },
);
userSchema.index({ email: 1 }, { unique: true });
const boardSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    revision: { type: Number, required: true, default: 0, min: 0 },
    accessVersion: { type: Number, default: 0 },
    scene: { type: Schema.Types.Mixed, required: true },
    elementVersions: { type: Schema.Types.Mixed, default: () => ({}) },
  },
  { timestamps: true, versionKey: false, strict: 'throw' },
);
// Stable keyset ordering for the owner's recent boards.
boardSchema.index({ ownerId: 1, _id: -1 });
const membershipSchema = new Schema(
  {
    boardId: { type: Schema.Types.ObjectId, ref: 'Board', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['owner', 'editor', 'viewer'], required: true },
    authVersion: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false },
);
membershipSchema.index({ boardId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ userId: 1, _id: -1 });
const revisionSchema = new Schema(
  {
    boardId: { type: Schema.Types.ObjectId, ref: 'Board', required: true },
    sequence: { type: Number, required: true, min: 0 },
    scene: { type: Schema.Types.Mixed, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
revisionSchema.index({ boardId: 1, sequence: -1 }, { unique: true });
const operationSchema = new Schema(
  {
    boardId: { type: Schema.Types.ObjectId, ref: 'Board', required: true },
    operationId: { type: String, required: true, maxlength: 100 },
    sequence: { type: Number, required: true, min: 1 },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    payload: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
// Idempotency and monotonic replay are enforced independently per board.
operationSchema.index({ boardId: 1, operationId: 1 }, { unique: true });
operationSchema.index({ boardId: 1, sequence: 1 }, { unique: true });

// The database keeps only a digest of the rotating refresh token, never its bearer value.
const sessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true, select: false },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ userId: 1 });

export const User = model('User', userSchema);
export const Board = model('Board', boardSchema);
export const Membership = model('Membership', membershipSchema);
export const BoardRevision = model('BoardRevision', revisionSchema);
export const AcceptedOperation = model('AcceptedOperation', operationSchema);
export const AuthSession = model('AuthSession', sessionSchema);
export { Types };
