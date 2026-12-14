import { z } from 'zod';
const id = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,100}$/)
  .refine((value) => !['__proto__', 'constructor', 'prototype'].includes(value));
const coordinate = z.number().finite().min(-1e9).max(1e9);
const point = z.object({ x: coordinate, y: coordinate }).strict();
const matrix = z
  .tuple([coordinate, coordinate, coordinate, coordinate, coordinate, coordinate])
  .refine(([a, b, c, d]) => a * d - b * c !== 0);
const style = z
  .object({
    stroke: z.string().regex(/^#(?:[a-f0-9]{6}|[a-f0-9]{8})$/i),
    fill: z.string().regex(/^#(?:[a-f0-9]{6}|[a-f0-9]{8})$/i),
    opacity: z.number().min(0).max(1),
    width: z.number().positive().max(1024),
  })
  .strict();
const anchor = z.object({ id, local: point }).strict();
const base = {
  id,
  start: point,
  end: point,
  style: style.optional(),
  matrix: matrix.optional(),
  group: id.optional(),
};
const element = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.enum(['rectangle', 'ellipse', 'diamond', 'line']) }).strict(),
  z
    .object({
      ...base,
      kind: z.literal('arrow'),
      route: z.array(point).max(512).optional(),
      anchors: z.object({ start: anchor.optional(), end: anchor.optional() }).strict().optional(),
    })
    .strict(),
  z.object({ ...base, kind: z.literal('text'), text: z.string().max(4096) }).strict(),
  z
    .object({
      ...base,
      kind: z.enum(['pencil', 'eraser']),
      points: z.array(point).min(1).max(10000),
    })
    .strict(),
]);
export const boardId = z.string().regex(/^[a-f0-9]{24}$/i);
export const operationSchema = z
  .object({
    operationId: z.string().uuid(),
    boardId,
    elementId: id,
    expectedVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    kind: z.enum(['put', 'delete']),
    element: element.optional(),
  })
  .strict()
  .superRefine((op, ctx) => {
    if (
      (op.kind === 'put' && (!op.element || op.element.id !== op.elementId)) ||
      (op.kind === 'delete' && op.element)
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Operation payload does not match kind or element ID.',
      });
  });
export const cursorSchema = z
  .object({
    boardId,
    x: z.number().finite().min(-1e9).max(1e9),
    y: z.number().finite().min(-1e9).max(1e9),
  })
  .strict();
