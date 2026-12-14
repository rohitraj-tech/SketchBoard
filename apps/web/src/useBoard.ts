import { useReducer } from 'react';
import { bindArrow } from './engine/edits';
import { appendShape, emptyScene, type Shape } from './engine/scene';

export const branches = [
  { name: 'Discover', detail: 'Research & insights', tone: 'mint' },
  { name: 'Design', detail: 'Concepts & prototypes', tone: 'peach' },
  { name: 'Deliver', detail: 'Build & launch', tone: 'blue' },
] as const;

const initial = {
  example: true,
  scene: emptyScene,
  grid: true,
  paper: 'neutral',
  title: 'Product strategy',
};
type Board = typeof initial;
type History = { present: Board; past: Board[]; future: Board[] };
type Action =
  | { type: 'draw'; shape: Shape }
  | { type: 'edit'; patch: Partial<Board> }
  | { type: 'undo' | 'redo' };

/** Keep document edits undoable while transient selection, zoom and open panels stay independent. */
function reduce(history: History, action: Action): History {
  const { past, present, future } = history;
  if (action.type === 'draw')
    return reduce(history, {
      type: 'edit',
      patch: { scene: appendShape(present.scene, bindArrow(present.scene, action.shape)) },
    });
  if (action.type === 'edit') {
    const next = { ...present, ...action.patch };
    if (
      Object.keys(action.patch).every(
        (key) => next[key as keyof Board] === present[key as keyof Board],
      )
    )
      return history;
    return { past: [...past.slice(-49), present], present: next, future: [] };
  }
  if (action.type === 'undo') {
    const previous = past.at(-1);
    return previous
      ? { past: past.slice(0, -1), present: previous, future: [present, ...future] }
      : history;
  }
  const next = future[0];
  return next ? { past: [...past, present], present: next, future: future.slice(1) } : history;
}

/** Own the session-local document and its bounded undo history. */
export function useBoard() {
  return useReducer(reduce, { past: [], present: initial, future: [] });
}
