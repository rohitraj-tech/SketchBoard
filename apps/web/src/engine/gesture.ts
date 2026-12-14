import type { Point } from './geometry';
import type { Draft, InkStyle, ShapeKind } from './scene';

export interface ToolSettings {
  ink: InkStyle;
  text: string;
}
/** Every tool supplies the preview consumed by the renderer and a validity check at the commit boundary. */
export function beginGesture(kind: ShapeKind, start: Point, settings: ToolSettings) {
  const points = [start];
  const geometry =
    kind === 'text'
      ? { kind, text: settings.text.trim() }
      : kind === 'pencil' || kind === 'eraser'
        ? { kind, points }
        : { kind };
  let draft: Draft = { ...geometry, start, end: start, style: { ...settings.ink } };
  return {
    get preview() {
      return draft;
    },
    move(end: Point) {
      if (draft.end.x === end.x && draft.end.y === end.y) return;
      // Append samples only to this gesture's private buffer. After release the gesture is discarded.
      if (kind === 'pencil' || kind === 'eraser') points.push(end);
      draft = { ...draft, end };
    },
    finish(): Draft | null {
      const dx = draft.end.x - start.x,
        dy = draft.end.y - start.y;
      switch (draft.kind) {
        case 'eraser':
        case 'pencil':
          return draft; // A tap leaves a round mark.
        case 'text':
          return draft.text ? draft : null;
        case 'arrow':
        case 'line':
          return dx || dy ? draft : null;
        default:
          return dx && dy ? draft : null;
      }
    },
  };
}

/** Rotate the backwards shaft direction by ±30°. Clamp wing length to half the shaft for short arrows. */
export function arrowWings(start: Point, end: Point, width: number): Point[] {
  const dx = start.x - end.x,
    dy = start.y - end.y,
    length = Math.hypot(dx, dy);
  if (!length) return [];
  const angle = Math.atan2(dy, dx),
    wing = Math.min(length / 2, 8 + width * 2);
  return [-Math.PI / 6, Math.PI / 6].map((offset) => ({
    x: end.x + wing * Math.cos(angle + offset),
    y: end.y + wing * Math.sin(angle + offset),
  }));
}
