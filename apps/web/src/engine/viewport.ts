import type { Point } from './geometry';

/** Origin is the location of world (0,0) in canvas-local CSS pixels. Zoom is CSS pixels per world unit. */
export interface Viewport {
  readonly origin: Point;
  readonly zoom: number;
}

/** Apply the camera transform before converting CSS pixels to backing-store pixels. */
export function worldToScreen(point: Point, view: Viewport): Point {
  return { x: view.origin.x + point.x * view.zoom, y: view.origin.y + point.y * view.zoom };
}

/** Undo translation before dividing by zoom. Pointer coordinates already use CSS pixels, so DPR is excluded. */
export function screenToWorld(point: Point, view: Viewport): Point {
  return { x: (point.x - view.origin.x) / view.zoom, y: (point.y - view.origin.y) / view.zoom };
}
