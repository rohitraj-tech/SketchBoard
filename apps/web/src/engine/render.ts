import { bounds } from './geometry';
import { identity } from './affine';
import { defaultInk, type Scene, type Draft } from './scene';
import { arrowWings } from './gesture';
import { worldToScreen, type Viewport } from './viewport';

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

function draw(ctx: CanvasRenderingContext2D, shape: Draft, dark: boolean, preview = false) {
  const { start, end, kind } = shape;
  // Old snapshots have no explicit style and retain their original theme-dependent palette.
  const style = shape.style ?? {
    ...defaultInk,
    stroke: dark ? '#ddccff' : '#644798',
    fill: kind === 'ellipse' ? '#93d5be88' : '#b5a2ed88',
  };
  ctx.globalAlpha = style.opacity * (preview && kind !== 'eraser' ? 0.65 : 1);
  ctx.strokeStyle = style.stroke;
  ctx.fillStyle = style.fill;
  ctx.lineWidth = style.width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (shape.kind === 'text') {
    ctx.font = 16 + style.width * 2 + 'px system-ui';
    ctx.textBaseline = 'top';
    ctx.fillStyle = style.stroke;
    ctx.fillText(shape.text, end.x, end.y);
    return;
  }
  if (shape.kind === 'pencil' || shape.kind === 'eraser') {
    // Replay an eraser as a mask in scene order. Later ink remains visible and undo restores underlying marks.
    ctx.save();
    if (shape.kind === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = style.width * 6;
    }
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    for (const point of shape.points) ctx.lineTo(point.x, point.y);
    if (shape.points.length === 1) {
      ctx.arc(start.x, start.y, ctx.lineWidth / 2, 0, 2 * Math.PI);
      ctx.fillStyle = style.stroke;
      ctx.fill();
    } else ctx.stroke();
    ctx.restore();
    return;
  }
  const { left, top, width, height } = bounds(start, end);
  ctx.beginPath();
  if (kind === 'line' || kind === 'arrow') {
    ctx.moveTo(start.x, start.y);
    if (shape.kind === 'arrow')
      for (const waypoint of shape.route ?? []) ctx.lineTo(waypoint.x, waypoint.y);
    ctx.lineTo(end.x, end.y);
    if (kind === 'arrow')
      for (const wing of arrowWings(
        shape.kind === 'arrow' ? (shape.route?.at(-1) ?? start) : start,
        end,
        style.width,
      )) {
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(wing.x, wing.y);
      }
  } else {
    if (kind === 'rectangle') ctx.rect(left, top, width, height);
    else if (kind === 'diamond') {
      // Connecting the four edge midpoints works for all drag quadrants after bounds normalization.
      ctx.moveTo(left + width / 2, top);
      ctx.lineTo(left + width, top + height / 2);
      ctx.lineTo(left + width / 2, top + height);
      ctx.lineTo(left, top + height / 2);
      ctx.closePath();
    } else
      ctx.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, 2 * Math.PI);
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
  for (const element of scene.elements) {
    ctx.save();
    ctx.transform(...(element.matrix ?? identity));
    draw(ctx, element, dark);
    ctx.restore();
  }
  if (draft) draw(ctx, draft, dark, true);
}
