import { bindInput, type Tool } from './input';
import { gridPoint } from './snapping';
import { home, type Camera } from './navigation';
import { bindSelection, drawSelection } from './selection';
import { render, scheduler } from './render';
import type { Draft } from './scene';
import type { ToolSettings } from './gesture';
import { emptyScene, type Scene } from './scene';
import { screenToWorld, type Viewport } from './viewport';

/** Bind the native canvas for one mount. All DOM listeners, observer and pending frames belong to this instance. */
export function mountCanvas(
  canvas: HTMLCanvasElement,
  commit: (draft: Draft) => void,
  edit: (scene: Scene) => void,
  notify: (count: number) => void,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('SketchBoard requires a Canvas 2D context.');
  let scene = emptyScene,
    dark = false,
    dpr = 1;
  let view: Viewport = { origin: { x: 0, y: 0 }, zoom: 1 };
  let camera = home,
    snap = false,
    tool: Tool = 'select';
  function positionCamera() {
    view = {
      zoom: camera.scale,
      origin: {
        x: canvas.clientWidth / 2 + camera.pan.x,
        y: canvas.clientHeight / 2 + camera.pan.y,
      },
    };
  }
  const frames = scheduler(
    () => {
      render(ctx, selection.preview ?? scene, view, dpr, input.draft, dark);
      drawSelection(ctx, selection.box, view.zoom);
      const { x, y } = selection.guides;
      if (x !== undefined || y !== undefined) {
        // Guide positions are world coordinates; draw their full length in viewport CSS pixels.
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#cd459a';
        ctx.beginPath();
        if (x !== undefined) {
          const sx = x * view.zoom + view.origin.x;
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, canvas.clientHeight);
        }
        if (y !== undefined) {
          const sy = y * view.zoom + view.origin.y;
          ctx.moveTo(0, sy);
          ctx.lineTo(canvas.clientWidth, sy);
        }
        ctx.stroke();
        ctx.restore();
      }
    },
    window.requestAnimationFrame.bind(window),
    window.cancelAnimationFrame.bind(window),
  );
  function point(event: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    return screenToWorld({ x: event.clientX - box.left, y: event.clientY - box.top }, view);
  }
  const input = bindInput(
    canvas,
    (e) => (snap && tool !== 'pencil' && tool !== 'eraser' ? gridPoint(point(e)) : point(e)),
    frames.dirty,
    commit,
  );
  const selection = bindSelection(
    canvas,
    point,
    () => scene,
    () => view.zoom,
    frames.dirty,
    edit,
    notify,
    () => snap,
  );
  function resize() {
    const box = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    // CSS controls layout. The backing buffer needs one sample per physical pixel on high-density displays.
    const width = Math.round(box.width * dpr),
      height = Math.round(box.height * dpr);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    positionCamera();
    input.cancel();
    selection.cancel();
    frames.dirty();
  }
  // A monitor switch can change DPR without resizing the element. Re-arm against the new resolution.
  let resolution: MediaQueryList;
  function watchResolution() {
    resolution?.removeEventListener('change', watchResolution);
    resize();
    resolution = matchMedia('(resolution: ' + dpr + 'dppx)');
    resolution.addEventListener('change', watchResolution);
  }
  watchResolution();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  return {
    command: selection.command,
    update(
      next: Scene,
      nextCamera: Camera,
      nextTool: Tool,
      night: boolean,
      settings: ToolSettings,
      snapping: boolean,
    ) {
      tool = nextTool;
      snap = snapping;
      input.setTool(tool, settings);
      selection.enable(tool === 'select');
      if (next === scene && nextCamera === camera && night === dark) return;
      if (next !== scene || nextCamera !== camera) input.cancel();
      if (next !== scene) selection.sync(next);
      else if (nextCamera !== camera) selection.cancel();
      scene = next;
      camera = nextCamera;
      positionCamera();
      dark = night;
      frames.dirty();
    },
    dispose() {
      observer.disconnect();
      resolution.removeEventListener('change', watchResolution);
      input.dispose();
      selection.dispose();
      frames.dispose();
    },
  };
}
