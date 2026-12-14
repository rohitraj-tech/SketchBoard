import { identity, inverse, mapPoint } from './affine';
import { arrowWings } from './gesture';
import type { Point } from './geometry';
import type { Shape, Scene } from './scene';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** Project onto the segment and clamp t to [0,1] so endpoints and one-point paths are selectable. */
export function segmentDistance(p: Point, a: Point, b: Point) {
  const x = b.x - a.x,
    y = b.y - a.y,
    len = x * x + y * y;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / len)) : 0;
  return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y);
}
function extent(points: readonly Point[]): Box {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const p of points) {
    left = Math.min(left, p.x);
    top = Math.min(top, p.y);
    right = Math.max(right, p.x);
    bottom = Math.max(bottom, p.y);
  }
  return { left, top, right, bottom };
}
export function corners(b: Box) {
  return [
    { x: b.left, y: b.top },
    { x: b.right, y: b.top },
    { x: b.right, y: b.bottom },
    { x: b.left, y: b.bottom },
  ];
}
let measure: CanvasRenderingContext2D | null = null;
function localBox(s: Shape): Box {
  // Imported paths may omit the initial moveTo from their sample array.
  if (s.kind === 'pencil' || s.kind === 'eraser') return extent([s.start, ...s.points]);
  if (s.kind === 'arrow')
    return extent([
      s.start,
      ...(s.route ?? []),
      s.end,
      ...arrowWings(s.route?.at(-1) ?? s.start, s.end, s.style?.width ?? 2),
    ]);
  if (s.kind === 'text') {
    measure ??= document.createElement('canvas').getContext('2d');
    if (!measure) throw Error('Cannot measure text selection bounds.');
    const size = 16 + (s.style?.width ?? 2) * 2;
    measure.font = size + 'px system-ui';
    return extent([s.end, { x: s.end.x + measure.measureText(s.text).width, y: s.end.y + size }]);
  }
  return extent([s.start, s.end]);
}
/** World-axis bounds conservatively enclose rotated shapes. Union all selected boxes in one pass. */
export function selectionBox(shapes: readonly Shape[]): Box | null {
  if (!shapes.length) return null;
  return extent(
    shapes.flatMap((s) => corners(localBox(s)).map((p) => mapPoint(s.matrix ?? identity, p))),
  );
}
function inside(p: Point, b: Box, t: number) {
  return p.x >= b.left - t && p.x <= b.right + t && p.y >= b.top - t && p.y <= b.bottom + t;
}
function matches(s: Shape, world: Point, tolerance: number) {
  const matrix = s.matrix ?? identity;
  const b = localBox(s),
    worldBox = extent(corners(b).map((p) => mapPoint(matrix, p)));
  const stroke = (s.style?.width ?? 2) * (s.kind === 'eraser' ? 3 : 0.5);
  const scale = Math.hypot(matrix[0], matrix[1], matrix[2], matrix[3]);
  if (!inside(world, worldBox, tolerance + stroke * scale)) return false;
  const p = mapPoint(inverse(matrix), world);
  // The stroke footprint lives in local units. Test the extra cursor tolerance in world units
  // so stretching a horizontal line lengthwise does not widen its selectable stroke.
  const near = (a: Point, z: Point) =>
    segmentDistance(p, a, z) <= stroke ||
    segmentDistance(world, mapPoint(matrix, a), mapPoint(matrix, z)) <= tolerance;
  switch (s.kind) {
    case 'line':
      return near(s.start, s.end);
    case 'arrow': {
      const points = [s.start, ...(s.route ?? []), s.end];
      return (
        points.slice(1).some((v, i) => near(points[i]!, v)) ||
        arrowWings(points.at(-2)!, s.end, s.style?.width ?? 2).some((w) => near(s.end, w))
      );
    }
    case 'pencil':
    case 'eraser':
      return s.points.some((v, i) => near(s.points[i - 1] ?? s.start, v));
    default: {
      // Normalize local coordinates about the center: ellipse uses squared radius, diamond uses Manhattan radius.
      const rx = (b.right - b.left) / 2,
        ry = (b.bottom - b.top) / 2;
      const pad =
        stroke +
        tolerance /
          Math.max(
            0.001,
            Math.min(Math.hypot(matrix[0], matrix[1]), Math.hypot(matrix[2], matrix[3])),
          );
      const x = Math.abs(p.x - b.left - rx) / (rx + pad),
        y = Math.abs(p.y - b.top - ry) / (ry + pad);
      if (s.kind === 'ellipse') return x * x + y * y <= 1;
      if (s.kind === 'diamond') return x + y <= 1;
      return inside(p, b, pad);
    }
  }
}
/** Reverse paint order costs O(elements + sampled path points) worst case. Fully erased pixels block older hits. */
export function pick(
  scene: Scene,
  p: Point,
  tolerance: number,
  targetsOnly = false,
): Shape | undefined {
  for (let i = scene.elements.length - 1; i >= 0; i--) {
    const s = scene.elements[i];
    if (!s || s.style?.opacity === 0) continue;
    if (targetsOnly && !['rectangle', 'diamond', 'ellipse', 'text'].includes(s.kind)) continue;
    if (!matches(s, p, s.kind === 'eraser' ? 0 : tolerance)) continue;
    if (s.kind !== 'eraser') return s;
    if ((s.style?.opacity ?? 1) === 1) return;
  }
}
