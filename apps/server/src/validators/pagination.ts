import { z } from 'zod';
const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);
export const paginationSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    before: objectId.optional(),
  })
  .strict();
export const objectIdSchema = objectId;
