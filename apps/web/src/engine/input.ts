import type { Point } from './geometry';
import type { Draft } from './render';
import type { ShapeKind } from './scene';
export type Tool = ShapeKind | 'select';

/** Idle has no capture. Drawing owns one pointer and a private draft until release or cancellation. */
export function bindInput(
  canvas: HTMLCanvasElement,
  point: (event: PointerEvent) => Point,
  dirty: () => void,
  commit: (draft: Draft) => void,
) {
  let tool: Tool = 'select';
  let active: { pointer: number; draft: Draft } | null = null;
  const listeners = new AbortController();
  function cancel() {
    if (!active) return;
    const id = active.pointer;
    active = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    dirty();
  }
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (active || tool === 'select' || event.button !== 0 || !event.isPrimary) return;
      const start = point(event);
      canvas.setPointerCapture(event.pointerId);
      active = { pointer: event.pointerId, draft: { kind: tool, start, end: start } };
      dirty();
    },
    { signal: listeners.signal },
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (active?.pointer !== event.pointerId) return;
      active.draft = { ...active.draft, end: point(event) };
      dirty();
    },
    { signal: listeners.signal },
  );
  canvas.addEventListener(
    'pointerup',
    (event) => {
      if (active?.pointer !== event.pointerId) return;
      const draft = { ...active.draft, end: point(event) };
      cancel();
      // Clicks are not strokes. Flat boxes have no area, but horizontal and vertical lines are valid.
      const dx = draft.end.x - draft.start.x,
        dy = draft.end.y - draft.start.y;
      if (draft.kind === 'line' ? dx !== 0 || dy !== 0 : dx !== 0 && dy !== 0) commit(draft);
    },
    { signal: listeners.signal },
  );
  for (const type of ['pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(
      type,
      (event) => {
        if (active?.pointer === event.pointerId) cancel();
      },
      { signal: listeners.signal },
    );
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') cancel();
    },
    { signal: listeners.signal },
  );
  window.addEventListener('blur', cancel, { signal: listeners.signal });
  return {
    get draft() {
      return active?.draft ?? null;
    },
    setTool(next: Tool) {
      if (tool !== next) cancel();
      tool = next;
    },
    cancel,
    dispose() {
      listeners.abort();
      cancel();
    },
  };
}
