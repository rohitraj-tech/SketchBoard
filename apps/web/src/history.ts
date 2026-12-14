import { bindArrow } from './engine/edits';
import { appendShape, emptyScene, type Scene, type Shape } from './engine/scene';

export const initialBoard = {
  example: true,
  scene: emptyScene,
  grid: true,
  paper: 'neutral',
  title: 'Product strategy',
};
export type Board = typeof initialBoard;
type Fields = Partial<Omit<Board, 'scene'>>;
type Delta = {
  fields: Fields;
  upsert: readonly Shape[];
  remove: readonly string[];
  order?: readonly string[];
};
type Command = { forward: Delta; backward: Delta };
export type History = { present: Board; past: readonly Command[]; future: readonly Command[] };
export type Action =
  | { type: 'draw'; shape: Shape }
  | { type: 'edit'; patch: Partial<Board> }
  | { type: 'undo' }
  | { type: 'redo' };
export const historyLimit = 50;
export const initialHistory: History = { present: initialBoard, past: [], future: [] };

/** A command records only changed values and elements. Layer changes also need an ID ordering. */
function delta(from: Board, to: Board): Delta {
  const fields: Fields = {};
  if (from.title !== to.title) fields.title = to.title;
  if (from.grid !== to.grid) fields.grid = to.grid;
  if (from.example !== to.example) fields.example = to.example;
  if (from.paper !== to.paper) fields.paper = to.paper;
  if (from.scene === to.scene) return { fields, upsert: [], remove: [] };
  const previous = new Map(from.scene.elements.map((s) => [s.id, s]));
  const ids = new Set(to.scene.elements.map((s) => s.id));
  const upsert = to.scene.elements.filter((s) => previous.get(s.id) !== s);
  const remove = from.scene.elements.filter((s) => !ids.has(s.id)).map((s) => s.id);
  // Map insertion order already handles appends and deletes; store an order only when replay would differ.
  const natural = [...previous.keys()]
    .filter((id) => ids.has(id))
    .concat(upsert.filter((s) => !previous.has(s.id)).map((s) => s.id));
  const needsOrder = to.scene.elements.some((s, i) => natural[i] !== s.id);
  return { fields, upsert, remove, ...(needsOrder ? { order: [...ids] } : {}) };
}
function apply(board: Board, d: Delta): Board {
  let scene: Scene = board.scene;
  if (d.upsert.length || d.remove.length || d.order) {
    const index = new Map(scene.elements.map((s) => [s.id, s]));
    for (const id of d.remove) index.delete(id);
    for (const s of d.upsert) index.set(s.id, s);
    scene = {
      ...scene,
      elements: d.order ? d.order.map((id) => index.get(id)!) : [...index.values()],
    };
  }
  return { ...board, ...d.fields, scene };
}
/** Only completed document operations enter this reducer. Both stacks share a 50-command budget:
 * undo/redo transfer immutable commands, while a new edit discards its abandoned redo branch. */
export function reduceHistory(h: History, a: Action): History {
  if (a.type === 'undo' || a.type === 'redo') {
    const undo = a.type === 'undo',
      source = undo ? h.past : h.future,
      cmd = source.at(-1);
    if (!cmd) return h;
    return {
      present: apply(h.present, undo ? cmd.backward : cmd.forward),
      past: undo ? source.slice(0, -1) : [...h.past, cmd],
      future: undo ? [...h.future, cmd] : source.slice(0, -1),
    };
  }
  const patch =
    a.type === 'edit'
      ? a.patch
      : { scene: appendShape(h.present.scene, bindArrow(h.present.scene, a.shape)) };
  const next = { ...h.present, ...patch },
    forward = delta(h.present, next);
  if (
    !forward.order &&
    !forward.upsert.length &&
    !forward.remove.length &&
    !Object.keys(forward.fields).length
  )
    return h;
  const cmd = { forward, backward: delta(next, h.present) };
  return { present: next, past: [...h.past.slice(1 - historyLimit), cmd], future: [] };
}
