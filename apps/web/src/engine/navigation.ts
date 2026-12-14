import type { Box } from './picking';
import type { Point } from './geometry';
/** Pan is measured in CSS pixels relative to the viewport center. Resizing preserves the viewed world center. */
export interface Camera {
  pan: Point;
  scale: number;
}
export const home: Camera = { pan: { x: 0, y: 0 }, scale: 1 };
export const minZoom = 0.01,
  maxZoom = 8;
export function panBy(camera: Camera, x: number, y: number): Camera {
  return { ...camera, pan: { x: camera.pan.x + x, y: camera.pan.y + y } };
}
/** With anchor relative to viewport center, world=(anchor-pan)/oldScale.
 * Solve anchor=world*newScale+newPan so the cursor stays over the same world point. */
export function zoomAt(camera: Camera, scale: number, anchor: Point): Camera {
  scale = Math.max(minZoom, Math.min(maxZoom, scale));
  const ratio = scale / camera.scale;
  return {
    scale,
    pan: {
      x: anchor.x - (anchor.x - camera.pan.x) * ratio,
      y: anchor.y - (anchor.y - camera.pan.y) * ratio,
    },
  };
}
/** Scale the complete bounds into the usable rectangle, then move their midpoint to the screen center. */
export function fitCamera(box: Box | null, w: number, h: number): Camera {
  if (!box) return home;
  const scale = Math.min(
    maxZoom,
    Math.max(1, w - 48) / Math.max(1, box.right - box.left),
    Math.max(1, h - 48) / Math.max(1, box.bottom - box.top),
  );
  return {
    scale,
    pan: { x: (-(box.left + box.right) * scale) / 2, y: (-(box.top + box.bottom) * scale) / 2 },
  };
}
/** Let the browser own composition, text editing, form controls and modal keyboard navigation. */
export function editorKey(e: KeyboardEvent) {
  return (
    !e.defaultPrevented &&
    !e.isComposing &&
    !document.querySelector('dialog[open]') &&
    !(
      e.target instanceof Element &&
      e.target.closest(
        'input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox]',
      )
    )
  );
}
