import type { Box } from './picking';
import type { Point } from './geometry';
export const gridStep = 18;
export const gridPoint = (p: Point): Point => ({
  x: Math.round(p.x / gridStep) * gridStep,
  y: Math.round(p.y / gridStep) * gridStep,
});
export interface Guides {
  x?: number;
  y?: number;
}
/** Compare the moving edges and center to stationary edges and centers in O(n).
 * A six-screen-pixel magnetic radius is converted to world units so zoom doesn't change its feel. */
export function snapMove(box: Box, delta: Point, others: readonly Box[], zoom: number) {
  const guides: Guides = {};
  function axis(key: 'x' | 'y', low: 'left' | 'top', high: 'right' | 'bottom') {
    const anchors = (b: Box) => [b[low], (b[low] + b[high]) / 2, b[high]];
    let nearest = 6 / zoom,
      correction: number | undefined;
    const moving = anchors(box).map((p) => p + delta[key]);
    for (const other of others)
      for (const target of anchors(other))
        for (const value of moving) {
          const diff = target - value;
          if (Math.abs(diff) <= nearest) {
            nearest = Math.abs(diff);
            correction = diff;
            guides[key] = target;
          }
        }
    return delta[key] + (correction ?? Math.round(moving[0]! / gridStep) * gridStep - moving[0]!);
  }
  return { offset: { x: axis('x', 'left', 'right'), y: axis('y', 'top', 'bottom') }, guides };
}
