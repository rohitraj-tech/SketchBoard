/** Points are expressed in world units unless an API explicitly requests CSS screen pixels. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Drag endpoints remain ordered for lines. Closed shapes use positive bounding dimensions. */
export function bounds(a: Point, b: Point) {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}
