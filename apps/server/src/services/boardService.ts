import { listMemberBoards } from '../repositories/boardRepository.js';
import { objectIdSchema, paginationSchema } from '../validators/pagination.js';

/** Validate both the authenticated principal and pagination before constructing database queries. */
export async function listBoards(userId: string, query: unknown) {
  const principal = objectIdSchema.parse(userId);
  const page = paginationSchema.parse(query);
  return listMemberBoards(principal, page.limit, page.before);
}
