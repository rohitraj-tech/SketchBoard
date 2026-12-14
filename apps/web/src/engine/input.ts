import type { Point } from './geometry';
import { beginGesture, type ToolSettings } from './gesture';
import { defaultInk, type Draft, type ShapeKind } from './scene';
export type Tool = ShapeKind | 'select' | 'hand';

/** Idle has no capture. Drawing owns one pointer and a private draft until release or cancellation. */
export function bindInput(
  canvas: HTMLCanvasElement,
  point: (event: PointerEvent) => Point,
  dirty: () => void,
  commit: (draft: Draft) => void,
) {
  let tool: Tool = 'select';
  let settings: ToolSettings = { ink: defaultInk, text: 'Text' };
  let active: { pointer: number; gesture: ReturnType<typeof beginGesture> } | null = null;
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
      if (active || tool === 'select' || tool === 'hand' || event.button !== 0 || !event.isPrimary)
        return;
      const start = point(event);
      canvas.setPointerCapture(event.pointerId);
      active = { pointer: event.pointerId, gesture: beginGesture(tool, start, settings) };
      dirty();
    },
    { signal: listeners.signal },
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (active?.pointer !== event.pointerId) return;
      // Browsers can deliver several pen positions in one move. Preserve their order through tight turns.
      for (const sample of event.getCoalescedEvents?.() ?? []) active.gesture.move(point(sample));
      active.gesture.move(point(event));
      dirty();
    },
    { signal: listeners.signal },
  );
  canvas.addEventListener(
    'pointerup',
    (event) => {
      if (active?.pointer !== event.pointerId) return;
      active.gesture.move(point(event));
      const draft = active.gesture.finish();
      cancel();
      if (draft) commit(draft);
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
      return active?.gesture.preview ?? null;
    },
    setTool(next: Tool, options: ToolSettings) {
      settings = options;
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
