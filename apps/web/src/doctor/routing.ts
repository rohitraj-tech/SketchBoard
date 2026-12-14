import type { Point } from '../engine/geometry';
import type { Box } from '../engine/picking';
import { expand, segmentBox, SpatialHash } from './geometry';

const cell = 24,
  clearance = 8,
  maxVisited = 12000;
/** Bounded grid A*: Manhattan distance is admissible for four-direction moves. A binary heap makes
 * search O(V log V + E) within the 12,000-node budget. Obstacle hashing limits each edge test.
 * Returns no suggestion if the budget, 512-waypoint limit, or endpoint clearance cannot be met. */
export function routeAround(start: Point, end: Point, obstacles: readonly Box[]): Point[] | null {
  const padded = obstacles.map((b) => expand(b, clearance)),
    hash = new SpatialHash<Box>();
  for (const b of padded) hash.insert(b, b);
  function clear(a: Point, b: Point) {
    const query = {
      left: Math.min(a.x, b.x),
      right: Math.max(a.x, b.x),
      top: Math.min(a.y, b.y),
      bottom: Math.max(a.y, b.y),
    };
    for (const obstacle of hash.query(query)) if (segmentBox(a, b, obstacle)) return false;
    return true;
  }
  const sx = Math.round(start.x / cell),
    sy = Math.round(start.y / cell),
    ex = Math.round(end.x / cell),
    ey = Math.round(end.y / cell);
  const point = (x: number, y: number) => ({ x: x * cell, y: y * cell });
  if (!clear(start, point(sx, sy)) || !clear(point(ex, ey), end)) return null;
  // Bound the search around the endpoints, while still allowing several detours around obstacles.
  const margin = 20,
    minX = Math.min(sx, ex) - margin,
    maxX = Math.max(sx, ex) + margin,
    minY = Math.min(sy, ey) - margin,
    maxY = Math.max(sy, ey) + margin;
  type Entry = { x: number; y: number; g: number; f: number; key: string };
  const key = (x: number, y: number) => x + ',' + y,
    heap: Entry[] = [],
    cost = new Map<string, number>(),
    parent = new Map<string, string>();
  function push(e: Entry) {
    heap.push(e);
    let i = heap.length - 1;
    while (i > 0) {
      const p = Math.floor((i - 1) / 2);
      if (heap[p]!.f <= e.f) break;
      heap[i] = heap[p]!;
      i = p;
    }
    heap[i] = e;
  }
  function pop() {
    const first = heap[0]!,
      last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      while (i * 2 + 1 < heap.length) {
        let c = i * 2 + 1;
        if (c + 1 < heap.length && heap[c + 1]!.f < heap[c]!.f) c++;
        if (heap[c]!.f >= last.f) break;
        heap[i] = heap[c]!;
        i = c;
      }
      heap[i] = last;
    }
    return first;
  }
  const initial = key(sx, sy);
  cost.set(initial, 0);
  push({ x: sx, y: sy, g: 0, f: Math.abs(ex - sx) + Math.abs(ey - sy), key: initial });
  let visited = 0,
    goal: string | undefined;
  while (heap.length && visited < maxVisited) {
    const current = pop();
    if (current.g !== cost.get(current.key)) continue;
    visited++;
    if (current.x === ex && current.y === ey) {
      goal = current.key;
      break;
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const x = current.x + dx,
        y = current.y + dy,
        k = key(x, y),
        g = current.g + 1;
      if (
        x < minX ||
        x > maxX ||
        y < minY ||
        y > maxY ||
        g >= (cost.get(k) ?? Infinity) ||
        !clear(point(current.x, current.y), point(x, y))
      )
        continue;
      cost.set(k, g);
      parent.set(k, current.key);
      push({ x, y, g, f: g + Math.abs(ex - x) + Math.abs(ey - y), key: k });
    }
  }
  if (!goal) return null;
  const path: Point[] = [];
  for (let at: string | undefined = goal; at; at = parent.get(at)) {
    const [x, y] = at.split(',').map(Number);
    path.push(point(x!, y!));
  }
  path.reverse();
  // Collapse collinear lattice points without changing the checked route.
  const compact: Point[] = [];
  for (const p of [start, ...path, end]) {
    while (compact.length >= 2) {
      const a = compact.at(-2)!,
        b = compact.at(-1)!;
      // A reversal is collinear too, but removing it can introduce an unchecked shortcut.
      if (
        (b.x - a.x) * (p.y - b.y) !== (b.y - a.y) * (p.x - b.x) ||
        (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y) < 0
      )
        break;
      compact.pop();
    }
    compact.push(p);
  }
  if (compact.length > 514) return null;
  // Verify the final compressed segments as well as the original grid edges.
  for (let i = 1; i < compact.length; i++) if (!clear(compact[i - 1]!, compact[i]!)) return null;
  return compact.slice(1, -1);
}
