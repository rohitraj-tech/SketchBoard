import type { Point } from './geometry';
/** Canvas matrix [a,b,c,d,e,f] maps (x,y) to (ax+cy+e,bx+dy+f). */
export type Matrix = readonly [number, number, number, number, number, number];
export const identity: Matrix = [1, 0, 0, 1, 0, 0];
export function mapPoint([a, b, c, d, e, f]: Matrix, p: Point): Point {
  return { x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f };
}
/** Composition applies the inner transform first, then the outer transform in world coordinates. */
export function compose([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix {
  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ];
}
/** Solve the two linear equations after removing translation; resize clamps keep the determinant nonzero. */
export function inverse([a, b, c, d, e, f]: Matrix): Matrix {
  const det = a * d - b * c;
  if (!det) throw Error('Cannot invert a collapsed element transform.');
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
export function translation(x: number, y: number): Matrix {
  return [1, 0, 0, 1, x, y];
}
/** Fix a pivot by translating it to zero before scaling/rotation and translating it back afterwards. */
export function around(p: Point, m: Matrix): Matrix {
  return compose(translation(p.x, p.y), compose(m, translation(-p.x, -p.y)));
}
