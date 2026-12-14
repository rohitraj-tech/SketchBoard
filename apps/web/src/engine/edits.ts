import { around, compose, identity, inverse, mapPoint, translation, type Matrix } from './affine';
import { corners, pick, type Box } from './picking';
import type { Scene, Shape, Anchor } from './scene';
import type { Point } from './geometry';

export type Handle = 0 | 1 | 2 | 3 | 'rotate' | 'move';
/** Handles are in world units; rotation handle spacing stays constant in screen pixels across zoom levels. */
export function handles(b: Box, zoom: number) {
  return [...corners(b), { x: (b.left + b.right) / 2, y: b.top - 24 / zoom }];
}
/** Compute each preview from the captured bounds. Signed scaling permits crossing the opposite corner
 * while a four-world-unit minimum avoids singular transforms. A flat axis retains its original scale. */
export function gestureMatrix(b: Box, handle: Handle, start: Point, p: Point): Matrix {
  if (handle === 'move') return translation(p.x - start.x, p.y - start.y);
  if (handle === 'rotate') {
    const center = { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
    const angle =
      Math.atan2(p.y - center.y, p.x - center.x) -
      Math.atan2(start.y - center.y, start.x - center.x);
    return around(center, [
      Math.cos(angle),
      Math.sin(angle),
      -Math.sin(angle),
      Math.cos(angle),
      0,
      0,
    ]);
  }
  const pts = corners(b),
    origin = pts[(handle + 2) % 4]!,
    corner = pts[handle]!;
  function factor(span: number, delta: number) {
    if (!span) return 1;
    const next = span + delta;
    return ((Math.sign(next) || Math.sign(span)) * Math.max(4, Math.abs(next))) / span;
  }
  return around(origin, [
    factor(corner.x - origin.x, p.x - start.x),
    0,
    0,
    factor(corner.y - origin.y, p.y - start.y),
    0,
    0,
  ]);
}

/** Bind only closed shapes/text and store each exact contact point in target-local coordinates. */
export function bindArrow(scene: Scene, s: Shape): Shape {
  if (s.kind !== 'arrow') return s;
  const anchors: { start?: Anchor; end?: Anchor } = {};
  for (const key of ['start', 'end'] as const) {
    const target = pick(scene, s[key], 0, true);
    if (target)
      anchors[key] = { id: target.id, local: mapPoint(inverse(target.matrix ?? identity), s[key]) };
  }
  return { ...s, anchors };
}
/** Resolve dependencies in O(n) using a target index. Missing targets leave the last world endpoint in place. */
export function resolve(elements: readonly Shape[]): Scene {
  const byId = new Map(elements.map((s) => [s.id, s]));
  return {
    version: 1,
    elements: elements.map((s) => {
      if (!s.anchors) return s;
      const next = { ...s, anchors: { ...s.anchors } };
      for (const key of ['start', 'end'] as const) {
        const anchor = s.anchors[key];
        if (!anchor) continue;
        const target = byId.get(anchor.id);
        // The binding is target-local, but an imported arrow may also have its own matrix.
        // Convert the world contact back into arrow-local coordinates before rendering it.
        if (target)
          next[key] = mapPoint(
            inverse(s.matrix ?? identity),
            mapPoint(target.matrix ?? identity, anchor.local),
          );
        else delete next.anchors[key];
      }
      // A route is tied to its original endpoints. Discard stale waypoints when an anchor moves.
      if (
        next.kind === 'arrow' &&
        next.route &&
        (next.start.x !== s.start.x ||
          next.start.y !== s.start.y ||
          next.end.x !== s.end.x ||
          next.end.y !== s.end.y)
      )
        delete next.route;
      return next;
    }),
  };
}
/** Moving an arrow alone detaches its anchors; moving a target updates attached endpoints. */
export function transform(scene: Scene, ids: ReadonlySet<string>, matrix: Matrix): Scene {
  return resolve(
    scene.elements.map((s) => {
      if (!ids.has(s.id)) return s;
      if (s.kind !== 'arrow') return { ...s, matrix: compose(matrix, s.matrix ?? identity) };
      const anchors = { ...s.anchors };
      for (const key of ['start', 'end'] as const)
        if (!ids.has(anchors[key]?.id ?? '')) delete anchors[key];
      // Conjugation maps a world-space gesture into the arrow's existing local coordinates.
      // This preserves imported rotated/scaled arrow matrices and their routed waypoints.
      const local = compose(inverse(s.matrix ?? identity), compose(matrix, s.matrix ?? identity));
      return {
        ...s,
        start: mapPoint(local, s.start),
        end: mapPoint(local, s.end),
        anchors,
        ...(s.kind === 'arrow' && s.route ? { route: s.route.map((p) => mapPoint(local, p)) } : {}),
      };
    }),
  );
}
/** Paste allocates fresh identities in two passes so internal groups and bindings follow their copied targets. */
export function copies(source: readonly Shape[], offset: number): readonly Shape[] {
  const ids = new Map(source.map((s) => [s.id, crypto.randomUUID()]));
  const groups = new Map<string, string>();
  const items = source.map((s) => {
    const next = { ...s, id: ids.get(s.id)! };
    if (s.group) {
      if (!groups.has(s.group)) groups.set(s.group, crypto.randomUUID());
      next.group = groups.get(s.group)!;
    }
    if (s.anchors) {
      next.anchors = {};
      for (const key of ['start', 'end'] as const) {
        const a = s.anchors[key],
          id = a && ids.get(a.id);
        if (id && a) next.anchors[key] = { ...a, id };
      }
    }
    return next;
  });
  return transform(
    { version: 1, elements: items },
    new Set(ids.values()),
    translation(offset, offset),
  ).elements;
}
