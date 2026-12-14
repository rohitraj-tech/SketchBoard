import { identity, mapPoint } from './affine';
import { selectionBox, type Box } from './picking';
import { render } from './render';
import type { Draft, Scene, Shape } from './scene';
import type { Viewport } from './viewport';
import { SpatialHash, intersects } from './spatial';

/** Metrics describe CPU work submitted to Canvas 2D, not GPU presentation latency. */
export interface FrameMetrics {
  total: number;
  visible: number;
  rendered: number;
  frameMs: number;
  queryMs: number;
  mode: 'indexed' | 'full';
  quality?: number;
}

/** Retain conservative paint bounds by immutable element identity. Weak keys let old undo
 * snapshots and their cached geometry be collected rather than growing a permanent cache. */
const boundsCache = new WeakMap<Shape, Box>();
function paintBounds(shape: Shape): Box {
  const cached = boundsCache.get(shape);
  if (cached) return cached;
  let b = selectionBox([shape])!;
  if (shape.kind === 'pencil' || shape.kind === 'eraser') {
    // Imported paths can omit the initial moveTo point from their sample array.
    const start = mapPoint(shape.matrix ?? identity, shape.start);
    b = {
      left: Math.min(b.left, start.x),
      right: Math.max(b.right, start.x),
      top: Math.min(b.top, start.y),
      bottom: Math.max(b.bottom, start.y),
    };
  }
  const m = shape.matrix ?? identity;
  // The Frobenius norm bounds any affine stretch, including shear. Erasers have 6x stroke width.
  const pad =
    (shape.style?.width ?? 2) *
    Math.hypot(m[0], m[1], m[2], m[3]) *
    (shape.kind === 'eraser' ? 3 : 1);
  const expanded = {
    left: b.left - pad,
    top: b.top - pad,
    right: b.right + pad,
    bottom: b.bottom + pad,
  };
  boundsCache.set(shape, expanded);
  return expanded;
}

/** Per-canvas index rebuilt on a new immutable scene snapshot. Candidate indices are sorted back
 * into scene order: in particular destination-out erasers must never move past later ink.
 * Index storage scales with occupied grid cells; very large bounds use SpatialHash's bounded fallback.
 * Text is always painted because font loading, glyph overhang and fallback fonts can change its bounds. */
export function createScaleRenderer() {
  let indexed: Scene | null = null;
  let index = new SpatialHash<number>(256);
  let boxes: (Box | null)[] = [];
  let text: number[] = [];
  function prepare(scene: Scene) {
    if (scene === indexed) return;
    indexed = scene;
    index = new SpatialHash<number>(256);
    boxes = [];
    text = [];
    scene.elements.forEach((shape, i) => {
      if (shape.kind === 'text') {
        boxes.push(null);
        text.push(i);
      } else {
        const box = paintBounds(shape);
        boxes.push(box);
        index.insert(i, box);
      }
    });
  }
  return {
    /** Small scenes bypass indexing; larger scenes query in world coordinates and paint in z-order. */
    render(
      ctx: CanvasRenderingContext2D,
      scene: Scene,
      view: Viewport,
      dpr: number,
      draft: Draft | null,
      dark: boolean,
    ): FrameMetrics {
      const started = performance.now();
      if (scene.elements.length < 100 || !Number.isFinite(view.zoom) || view.zoom <= 0) {
        render(ctx, scene, view, dpr, draft, dark);
        return {
          total: scene.elements.length,
          visible: scene.elements.length,
          rendered: scene.elements.length,
          frameMs: performance.now() - started,
          queryMs: 0,
          mode: 'full',
        };
      }
      prepare(scene);
      const queryStart = performance.now();
      // Invert CSS-to-world camera transform; DPR converts buffer pixels back to CSS pixels.
      // A two-pixel guard includes antialiasing near each viewport edge.
      const guard = 2 / view.zoom;
      const viewport = {
        left: -view.origin.x / view.zoom - guard,
        top: -view.origin.y / view.zoom - guard,
        right: (ctx.canvas.width / dpr - view.origin.x) / view.zoom + guard,
        bottom: (ctx.canvas.height / dpr - view.origin.y) / view.zoom + guard,
      };
      const selected = [...index.query(viewport)].filter((i) => intersects(viewport, boxes[i]!));
      selected.push(...text);
      selected.sort((a, b) => a - b);
      const queryMs = performance.now() - queryStart;
      render(
        ctx,
        { ...scene, elements: selected.map((i) => scene.elements[i]!) },
        view,
        dpr,
        draft,
        dark,
      );
      return {
        total: scene.elements.length,
        visible: selected.length,
        rendered: selected.length,
        frameMs: performance.now() - started,
        queryMs,
        mode: 'indexed',
      };
    },
  };
}
