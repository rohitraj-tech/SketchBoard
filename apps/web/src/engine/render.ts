import { bounds } from './geometry';
import type { Scene, Shape } from './scene';
import { worldToScreen, type Viewport } from './viewport';

export type Draft = Omit<Shape, 'id'>;

/** One pending frame coalesces invalidations. Clearing the handle before painting permits a new invalidation during paint. */
export function scheduler(
  paint: () => void,
  request: typeof requestAnimationFrame,
  cancel: typeof cancelAnimationFrame,
) {
  let frame: number | null = null;
  return {
    dirty() {
      if (frame === null)
        frame = request(() => {
          frame = null;
          paint();
        });
    },
    dispose() {
      if (frame !== null) cancel(frame);
      frame = null;
    },
  };
}

function draw(ctx: CanvasRenderingContext2D, shape: Draft) {
  const { start, end, kind } = shape;
  const { left, top, width, height } = bounds(start, end);
  ctx.beginPath();
  if (kind === 'line') {
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
  } else {
    if (kind === 'rectangle') ctx.rect(left, top, width, height);
    else ctx.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, 2 * Math.PI);
    ctx.fillStyle = kind === 'rectangle' ? '#b5a2ed88' : '#93d5be88';
    ctx.fill();
  }
  ctx.stroke();
}

/** Clear in physical pixels, then install the absolute world→CSS→device transform once per pass. */
export function render(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  view: Viewport,
  dpr: number,
  draft: Draft | null,
  dark: boolean,
) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const origin = worldToScreen({ x: 0, y: 0 }, view);
  ctx.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom, dpr * origin.x, dpr * origin.y);
  ctx.lineWidth = 2;
  ctx.strokeStyle = dark ? '#ddccff' : '#644798';
  for (const element of scene.elements) draw(ctx, element);
  if (draft) {
    ctx.save();
    ctx.globalAlpha = 0.65;
    draw(ctx, draft);
    ctx.restore();
  }
}
