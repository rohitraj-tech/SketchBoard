import { Board, Membership, Types } from '../models/index.js';

/** The caller must authenticate before invoking this repository. Membership is always part of the query. */
export async function listMemberBoards(userId: string, limit: number, before?: string) {
  const filter = {
    userId: new Types.ObjectId(userId),
    ...(before ? { _id: { $lt: new Types.ObjectId(before) } } : {}),
  };
  // Limit before joining and return only explicit public board fields. No client-supplied Mongo filters are used.
  const memberships = await Membership.find(filter)
    .sort({ _id: -1 })
    .limit(limit + 1)
    .select('boardId role')
    .lean()
    .exec();
  const page = memberships.slice(0, limit);
  const boards = await Board.find({ _id: { $in: page.map((item) => item.boardId) } })
    .select('_id title ownerId revision updatedAt')
    .lean()
    .exec();
  const byId = new Map(boards.map((board) => [String(board._id), board]));
  return {
    items: page.flatMap((item) => {
      const board = byId.get(String(item.boardId));
      return board
        ? [
            {
              id: String(board._id),
              title: board.title,
              ownerId: String(board.ownerId),
              revision: board.revision,
              updatedAt: board.updatedAt.toISOString(),
              role: item.role,
            },
          ]
        : [];
    }),
    nextCursor: memberships.length > limit && page.length ? String(page.at(-1)!._id) : null,
  };
}
