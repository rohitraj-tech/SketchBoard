import { identity, inverse, mapPoint, translation } from '../engine/affine';
import { transform } from '../engine/edits';
import { selectionBox, type Box } from '../engine/picking';
import type { Scene, Shape } from '../engine/scene';
import type { Point } from '../engine/geometry';
import { contains, intersects, segmentBox, SpatialHash } from './geometry';
import { routeAround } from './routing';

type Node = { shape: Shape; box: Box };
export interface Issue {
  id: string;
  rule: string;
  elements: string[];
  explanation: string;
  suggestion: string;
  corrected?: Scene;
}
export interface Context {
  scene: Scene;
  nodes: Node[];
  arrows: Shape[];
  byId: Map<string, Node>;
  targets: Map<string, Shape>;
  spatial: SpatialHash<Node>;
  graph: Map<string, Set<string>>;
  semantic: boolean;
}
export type Rule = (context: Context) => Issue[];
const world = (s: Shape, p: Point) => mapPoint(s.matrix ?? identity, p);
const arrowPoints = (s: Shape) =>
  [s.start, ...(s.kind === 'arrow' ? (s.route ?? []) : []), s.end].map((p) => world(s, p));
function replace(scene: Scene, replacement: Shape): Scene {
  return {
    ...scene,
    elements: scene.elements.map((s) => (s.id === replacement.id ? replacement : s)),
  };
}
function segmentBounds(a: Point, b: Point): Box {
  return {
    left: Math.min(a.x, b.x),
    right: Math.max(a.x, b.x),
    top: Math.min(a.y, b.y),
    bottom: Math.max(a.y, b.y),
  };
}

/** Broken binding rules only inspect explicit anchor records. An unbound/free arrow is intentional. */
const broken: Rule = (ctx) =>
  ctx.arrows.flatMap((arrow) => {
    const issues: Issue[] = [];
    for (const side of ['start', 'end'] as const) {
      const anchor = arrow.anchors?.[side];
      if (!anchor) continue;
      const target = ctx.targets.get(anchor.id),
        endpoint = world(arrow, arrow[side]);
      const attached = target && world(target, anchor.local);
      if (attached && Math.hypot(endpoint.x - attached.x, endpoint.y - attached.y) < 5) continue;
      const candidates = ctx.nodes.filter((n) => contains(n.box, endpoint));
      // A missing target is rebound only when the endpoint falls in exactly one node.
      const candidate = !target && candidates.length === 1 ? candidates[0] : undefined;
      const anchors = { ...arrow.anchors };
      if (candidate)
        anchors[side] = {
          id: candidate.shape.id,
          local: mapPoint(inverse(candidate.shape.matrix ?? identity), endpoint),
        };
      // An existing target owns the original anchor: move the endpoint back to it,
      // rather than creating a binding outside the target. A changed endpoint makes
      // any previously routed waypoints stale, so discard them.
      let corrected: Scene | undefined;
      if (attached && arrow.kind === 'arrow') {
        corrected = replace(ctx.scene, {
          ...arrow,
          route: [],
          [side]: mapPoint(inverse(arrow.matrix ?? identity), attached),
        });
      } else if (candidate) corrected = replace(ctx.scene, { ...arrow, anchors });
      issues.push({
        id: 'broken:' + arrow.id + ':' + side,
        rule: 'broken',
        elements: [arrow.id, ...(target ? [target.id] : [])],
        explanation: 'An explicit arrow binding points to a missing or displaced anchor.',
        suggestion: attached
          ? 'Move this endpoint back to its original anchor.'
          : candidate
            ? 'Attach this endpoint to the node containing it.'
            : 'Reconnect this endpoint manually; no unambiguous target was found.',
        ...(corrected ? { corrected } : {}),
      });
    }
    return issues;
  });
/** AABB overlap is deliberately conservative. Enclosed shapes, grouped objects, touching edges,
 * transparent shapes and minor overlaps are excluded because they are commonly intentional. */
const overlap: Rule = (ctx) => {
  const out: Issue[] = [];
  for (const a of ctx.nodes)
    for (const b of ctx.spatial.query(a.box)) {
      if (
        a.shape.id >= b.shape.id ||
        !intersects(a.box, b.box) ||
        (a.shape.group && a.shape.group === b.shape.group)
      )
        continue;
      const w = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left),
        h = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      const area = (x: Box) => (x.right - x.left) * (x.bottom - x.top),
        small = Math.min(area(a.box), area(b.box));
      const containment =
        (contains(a.box, { x: b.box.left, y: b.box.top }) &&
          contains(a.box, { x: b.box.right, y: b.box.bottom })) ||
        (contains(b.box, { x: a.box.left, y: a.box.top }) &&
          contains(b.box, { x: a.box.right, y: a.box.bottom }));
      if (w <= 0 || h <= 0 || !small || containment || (w * h) / small < 0.3) continue;
      let corrected: Scene | undefined;
      // Do not move a node away from an ungrouped text label.
      const hasLabel = ctx.scene.elements.some(
        (s) => s.kind === 'text' && contains(b.box, world(s, s.end)),
      );
      if (!hasLabel)
        for (let step = 1; step <= 20; step++) {
          const dx = step * 32,
            moved = { ...b.box, left: b.box.left + dx, right: b.box.right + dx };
          if (ctx.nodes.every((n) => n === b || !intersects(moved, n.box))) {
            corrected = transform(ctx.scene, new Set([b.shape.id]), translation(dx, 0));
            break;
          }
        }
      out.push({
        id: 'overlap:' + a.shape.id + ':' + b.shape.id,
        rule: 'overlap',
        elements: [a.shape.id, b.shape.id],
        explanation:
          'Two independent nodes have a substantial partial overlap. This may be intentional.',
        suggestion: corrected
          ? 'Move the second node to an open position.'
          : 'Review spacing manually; a safe automatic move was not found.',
        ...(corrected ? { corrected } : {}),
      });
    }
  return out;
};
/** Only arrows with two explicit bindings are semantic connectors; free arrows are never diagnosed. */
const crossing: Rule = (ctx) =>
  ctx.arrows.flatMap((arrow) => {
    const start = arrow.anchors?.start?.id,
      end = arrow.anchors?.end?.id;
    if (!start || !end || !ctx.byId.has(start) || !ctx.byId.has(end)) return [];
    const points = arrowPoints(arrow),
      hit = new Set<Node>();
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!;
      for (const n of ctx.spatial.query(segmentBounds(a, b)))
        if (n.shape.id !== start && n.shape.id !== end && segmentBox(a, b, n.box)) hit.add(n);
    }
    if (!hit.size) return [];
    const obstacles = ctx.nodes
      .filter((n) => n.shape.id !== start && n.shape.id !== end)
      .map((n) => n.box);
    const path = routeAround(points[0]!, points.at(-1)!, obstacles);
    const corrected =
      path && arrow.kind === 'arrow'
        ? replace(ctx.scene, {
            ...arrow,
            route: path.map((p) => mapPoint(inverse(arrow.matrix ?? identity), p)),
          })
        : undefined;
    return [
      {
        id: 'crossing:' + arrow.id,
        rule: 'crossing',
        elements: [arrow.id, ...[...hit].map((n) => n.shape.id)],
        explanation: 'A bound connector crosses an unrelated node.',
        suggestion: corrected
          ? 'Route around nearby nodes.'
          : 'Route manually; the bounded search found no safe path.',
        ...(corrected ? { corrected } : {}),
      },
    ];
  });
/** Graph adjacency is built once from valid bindings. This rule is opt-in because ordinary drawings
 * can contain deliberately disconnected marks. O(V + E), excluding bounding-box preparation. */
const disconnected: Rule = (ctx) =>
  !ctx.semantic || ctx.nodes.length < 2
    ? []
    : ctx.nodes
        .filter((n) => !ctx.graph.get(n.shape.id)?.size)
        .map((n) => ({
          id: 'disconnected:' + n.shape.id,
          rule: 'disconnected',
          elements: [n.shape.id],
          explanation: 'This node has no bound connection to another node.',
          suggestion: 'Connect it to another node if it belongs to the diagram.',
        }));
const labels: Rule = (ctx) =>
  !ctx.semantic
    ? []
    : ctx.nodes
        .filter(
          (n) =>
            !ctx.scene.elements.some(
              (s) => s.kind === 'text' && s.text.trim() && contains(n.box, world(s, s.end)),
            ),
        )
        .map((n) => ({
          id: 'label:' + n.shape.id,
          rule: 'label',
          elements: [n.shape.id],
          explanation: 'No text label starts inside this node.',
          suggestion: 'Add a descriptive text label inside the node.',
        }));
export const defaultRules: readonly Rule[] = [broken, overlap, crossing, disconnected, labels];

/** Inspect a snapshot without mutating it. Rules share hash maps, adjacency and a spatial index.
 * Typical cost is O(V + E + candidate pairs); dense scenes still have O(V²) potential overlaps. */
export function inspect(
  scene: Scene,
  semantic: boolean,
  rules: readonly Rule[] = defaultRules,
): Issue[] {
  const nodes: Node[] = scene.elements
    .filter((s) => ['rectangle', 'ellipse', 'diamond'].includes(s.kind) && s.style?.opacity !== 0)
    .map((shape) => ({ shape, box: selectionBox([shape])! }));
  const arrows = scene.elements.filter((s) => s.kind === 'arrow'),
    byId = new Map(nodes.map((n) => [n.shape.id, n])),
    spatial = new SpatialHash<Node>(),
    graph = new Map(nodes.map((n) => [n.shape.id, new Set<string>()]));
  for (const n of nodes) spatial.insert(n, n.box);
  for (const a of arrows) {
    const x = a.anchors?.start?.id,
      y = a.anchors?.end?.id;
    if (x && y && x !== y && graph.has(x) && graph.has(y)) {
      graph.get(x)!.add(y);
      graph.get(y)!.add(x);
    }
  }
  const targets = new Map(
    scene.elements
      .filter((s) => ['rectangle', 'ellipse', 'diamond', 'text'].includes(s.kind))
      .map((s) => [s.id, s]),
  );
  const ctx: Context = { scene, nodes, arrows, byId, targets, spatial, graph, semantic };
  return rules.flatMap((rule) => rule(ctx));
}
