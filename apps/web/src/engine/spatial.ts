import type { Point } from './geometry';
import type { Box } from './picking';

/** Closed AABBs use world coordinates. Inclusive contacts count for routing, but not overlap-area tests. */
export function contains(b: Box, p: Point) {
  return p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;
}
export function intersects(a: Box, b: Box) {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}
export function expand(b: Box, n: number): Box {
  return { left: b.left - n, top: b.top - n, right: b.right + n, bottom: b.bottom + n };
}
/** Liang–Barsky clips a parametric segment against four box half-planes in constant time.
 * Parallel edges and zero-length segments are handled without division by zero. */
export function segmentBox(a: Point, b: Point, box: Box) {
  let enter = 0,
    exit = 1;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  for (const [p, q] of [
    [-dx, a.x - box.left],
    [dx, box.right - a.x],
    [-dy, a.y - box.top],
    [dy, box.bottom - a.y],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) enter = Math.max(enter, t);
    else exit = Math.min(exit, t);
    if (enter > exit) return false;
  }
  return true;
}
/** Spatial hashing filters candidates before precise tests. Very large boxes use a bounded fallback
 * list so malformed or unusually large elements cannot allocate millions of grid cells. */
export class SpatialHash<T> {
  private cells = new Map<string, Set<T>>();
  private large: { item: T; box: Box }[] = [];
  constructor(private size = 128) {}
  private range(b: Box) {
    return [
      Math.floor(b.left / this.size),
      Math.floor(b.right / this.size),
      Math.floor(b.top / this.size),
      Math.floor(b.bottom / this.size),
    ] as const;
  }
  private bounded(range: readonly number[]) {
    const [x0, x1, y0, y1] = range as readonly [number, number, number, number];
    // Beyond safe integer precision, x++ or y++ can leave a value unchanged forever.
    // Transforming valid large document coordinates can reach this range even when
    // every input number is finite, so use the existing scan fallback instead.
    return range.every(Number.isSafeInteger) && (x1 - x0 + 1) * (y1 - y0 + 1) <= 4096;
  }
  insert(item: T, box: Box) {
    const range = this.range(box),
      [x0, x1, y0, y1] = range;
    if (!this.bounded(range)) {
      this.large.push({ item, box });
      return;
    }
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const key = x + ',' + y;
        let cell = this.cells.get(key);
        if (!cell) {
          cell = new Set();
          this.cells.set(key, cell);
        }
        cell.add(item);
      }
  }
  query(box: Box) {
    const range = this.range(box),
      [x0, x1, y0, y1] = range,
      found = new Set<T>();
    // A very large query scans existing buckets instead of iterating an unbounded coordinate range.
    if (!this.bounded(range)) {
      for (const cell of this.cells.values()) for (const item of cell) found.add(item);
    } else
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++)
          for (const item of this.cells.get(x + ',' + y) ?? []) found.add(item);
    for (const entry of this.large) if (intersects(box, entry.box)) found.add(entry.item);
    return found;
  }
}
