import { z } from 'zod';
import type { Board } from '../history';

export const automaticLimit = 50,
  checkpointLimit = 15;
export const maxFileBytes = 32 * 1024 * 1024;
const coord = z.number().finite().min(-1e9).max(1e9);
const point = z.object({ x: coord, y: coord }).strict();
const id = z.string().min(1).max(200);
const color = z.string().regex(/^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
const anchor = z.object({ id, local: point }).strict();
const base = z.object({
  id,
  start: point,
  end: point,
  group: id.optional(),
  style: z
    .object({
      stroke: color,
      fill: color,
      width: z.number().positive().max(1024),
      opacity: z.number().min(0).max(1),
    })
    .strict()
    .optional(),
  matrix: z
    .tuple([coord, coord, coord, coord, coord, coord])
    .refine(([a, b, c, d]) => a * d - b * c !== 0, 'Singular transform')
    .optional(),
});
const element = z.discriminatedUnion('kind', [
  base.extend({ kind: z.enum(['rectangle', 'ellipse', 'diamond', 'line']) }).strict(),
  base
    .extend({
      kind: z.literal('arrow'),
      route: z.array(point).max(512).optional(),
      anchors: z.object({ start: anchor.optional(), end: anchor.optional() }).strict().optional(),
    })
    .strict(),
  base.extend({ kind: z.literal('text'), text: z.string().max(4096) }).strict(),
  base
    .extend({ kind: z.enum(['pencil', 'eraser']), points: z.array(point).min(1).max(250000) })
    .strict(),
]);
const board = z
  .object({
    title: z.string().max(4096),
    paper: z.enum(['neutral', 'sand', 'sage']),
    example: z.boolean(),
    grid: z.boolean(),
    scene: z.object({ version: z.literal(1), elements: z.array(element).max(25000) }).strict(),
  })
  .strict()
  .superRefine((b, ctx) => {
    const shapes = new Map(b.scene.elements.map((s) => [s.id, s.kind]));
    if (shapes.size !== b.scene.elements.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate element ID' });
    for (const s of b.scene.elements)
      if (s.kind === 'arrow')
        for (const a of Object.values(s.anchors ?? {})) {
          if (a && !['rectangle', 'ellipse', 'diamond', 'text'].includes(shapes.get(a.id) ?? ''))
            ctx.addIssue({ code: 'custom', message: 'Invalid arrow target' });
        }
  });
export interface Snapshot {
  board: Board;
  name: string;
  time: number;
}
export interface Revision extends Snapshot {
  id: number;
  bucket: 'auto' | 'checkpoint';
}
const snapshot = z
  .object({ board, name: z.string().max(100), time: z.number().finite().nonnegative() })
  .strict();
const file = z.object({ format: z.literal('SketchBoard'), version: z.literal(1), board }).strict();
const archive = z
  .object({
    format: z.literal('SafeCanvas'),
    version: z.literal(1),
    revisions: z
      .array(snapshot)
      .min(1)
      .max(automaticLimit + checkpointLimit),
  })
  .strict();

/** Parse the entire file, including every archived revision and binding, before opening a write transaction. */
export function parseFile(raw: string): Snapshot[] {
  if (new Blob([raw]).size > maxFileBytes) throw Error('File exceeds the 32 MiB import limit.');
  const data: unknown = JSON.parse(raw);
  const result = z.union([file, archive]).safeParse(data);
  if (!result.success)
    throw Error(
      'Invalid or unsupported SketchBoard document. Check the version, geometry and element IDs.',
    );
  return 'board' in result.data
    ? [{ board: result.data.board as Board, name: '', time: Date.now() }]
    : (result.data.revisions as Snapshot[]);
}
export function validateBoard(value: unknown): Board {
  return board.parse(value) as Board;
}
export function documentJson(value: Board) {
  return JSON.stringify({ format: 'SketchBoard', version: 1, board: value });
}
export function backupJson(rows: readonly Snapshot[]) {
  if (!rows.length) throw Error('Wait for recovery history to finish loading.');
  const text = JSON.stringify({
    format: 'SafeCanvas',
    version: 1,
    revisions: rows.map(({ board, name, time }) => ({ board, name, time })),
  });
  if (new Blob([text]).size > maxFileBytes)
    throw Error('The full archive exceeds 32 MiB. Export the current board as JSON.');
  return text;
}
