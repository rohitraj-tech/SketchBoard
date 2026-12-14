import type { Point } from './geometry';
import { editorKey } from './navigation';
import { snapMove, type Guides } from './snapping';
import { pick, selectionBox, type Box } from './picking';
import { copies, gestureMatrix, handles, resolve, transform, type Handle } from './edits';
import type { Scene, Shape } from './scene';

export const commands = [
  'Duplicate',
  'Copy',
  'Paste',
  'Group',
  'Ungroup',
  'Bring to front',
  'Send to back',
  'Delete',
] as const;
export type Command = (typeof commands)[number];
export interface SelectionPort {
  command: (action: Command) => void;
}
type Drag = { source: Scene; pointer: number; start: Point; box: Box; handle: Handle };

/** Canvas editor state belongs to one mount. Preview scenes are immutable derivatives of the down-event snapshot. */
export function bindSelection(
  canvas: HTMLCanvasElement,
  point: (e: PointerEvent) => Point,
  getScene: () => Scene,
  zoom: () => number,
  dirty: () => void,
  commit: (s: Scene, base: Scene) => void,
  notify: (count: number) => void,
  snap: () => boolean,
) {
  let enabled = false,
    ids = new Set<string>(),
    drag: Drag | null = null,
    preview: Scene | null = null;
  let clipboard: readonly Shape[] = [],
    pasteStep = 1;
  let guides: Guides = {},
    targets: Box[] = [];
  const listeners = new AbortController(),
    signal = listeners.signal;
  const items = (scene: Scene) => scene.elements.filter((s) => ids.has(s.id));
  function editBox(scene: Scene) {
    // Most frames have no selection; avoid scanning every scene element for an empty overlay.
    if (!ids.size) return null;
    const box = selectionBox(items(scene));
    if (!box) return null;
    // Leave a draggable interior between corner handles on dots, thin lines and tiny shapes.
    const minSpan = 20 / zoom();
    const x = Math.max(0, minSpan - box.right + box.left) / 2,
      y = Math.max(0, minSpan - box.bottom + box.top) / 2;
    return { left: box.left - x, right: box.right + x, top: box.top - y, bottom: box.bottom + y };
  }
  function select(next: Iterable<string>) {
    ids = new Set(next);
    notify(ids.size);
    dirty();
  }
  function cancel() {
    const id = drag?.pointer;
    drag = null;
    preview = null;
    guides = {};
    targets = [];
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    dirty();
  }
  function sync(scene: Scene) {
    // Keep an active drag anchored to its original snapshot, even if another user edits meanwhile.
    if (drag) return;
    cancel();
    // Undo can restore a group while only one of its members is selected.
    const groups = new Set(
      items(scene)
        .map((s) => s.group)
        .filter(Boolean),
    );
    select(
      scene.elements
        .filter((s) => ids.has(s.id) || (s.group && groups.has(s.group)))
        .map((s) => s.id),
    );
  }
  function command(action: Command) {
    if (!enabled || drag) return;
    const scene = getScene(),
      selected = items(scene),
      rest = scene.elements.filter((s) => !ids.has(s.id));
    if (action === 'Paste' || action === 'Duplicate') {
      const clones = copies(
        action === 'Paste' ? clipboard : selected,
        16 * (action === 'Paste' ? pasteStep : 1),
      );
      if (!clones.length) return;
      if (action === 'Paste') pasteStep++;
      commit({ ...scene, elements: [...scene.elements, ...clones] }, scene);
      select(clones.map((s) => s.id));
      return;
    }
    if (!selected.length) return;
    switch (action) {
      case 'Copy':
        clipboard = selected;
        pasteStep = 1;
        return;
      case 'Delete':
        commit(resolve(rest), scene);
        select([]);
        return;
      case 'Group': {
        if (selected.length < 2) return;
        const group = crypto.randomUUID();
        commit(
          {
            ...scene,
            elements: scene.elements.map((s) => (ids.has(s.id) ? { ...s, group } : s)),
          },
          scene,
        );
        return;
      }
      case 'Ungroup':
        commit(
          {
            ...scene,
            elements: scene.elements.map((s) => {
              if (!ids.has(s.id) || !s.group) return s;
              const next = { ...s };
              delete next.group;
              return next;
            }),
          },
          scene,
        );
        return;
      case 'Bring to front':
        commit({ ...scene, elements: [...rest, ...selected] }, scene);
        return;
      case 'Send to back':
        commit({ ...scene, elements: [...selected, ...rest] }, scene);
        return;
    }
  }
  // Listen above the transparent canvas so an unhit starter-map button keeps its native click/focus behavior.
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (
        !enabled ||
        drag ||
        !e.isPrimary ||
        e.button !== 0 ||
        !(e.target instanceof Element) ||
        !e.target.closest('.viewport')
      )
        return;
      const scene = getScene(),
        p = point(e),
        box = editBox(scene);
      const index = box
        ? handles(box, zoom()).findIndex((h) => Math.hypot(h.x - p.x, h.y - p.y) <= 6 / zoom())
        : -1;
      let handle: Handle = index === 4 ? 'rotate' : index >= 0 ? (index as 0 | 1 | 2 | 3) : 'move';
      if (handle === 'move' || e.shiftKey) {
        const hit = pick(scene, p, 4 / zoom());
        if (!hit) {
          if (!e.shiftKey) select([]);
          return;
        }
        const group = hit.group
          ? scene.elements.filter((s) => s.group === hit.group).map((s) => s.id)
          : [hit.id];
        if (e.shiftKey) {
          const next = new Set(ids);
          for (const id of group) {
            if (ids.has(hit.id)) next.delete(id);
            else next.add(id);
          }
          select(next);
          e.preventDefault();
          return;
        }
        if (!ids.has(hit.id)) select(group);
        handle = 'move';
      }
      // Handle padding only affects picking. Scale the true geometry to enforce minimum dimensions.
      const current = selectionBox(items(scene));
      if (!current) return;
      e.preventDefault();
      e.stopPropagation();
      canvas.setPointerCapture(e.pointerId);
      drag = { source: scene, pointer: e.pointerId, start: p, box: current, handle };
      if (snap() && handle === 'move')
        targets = scene.elements
          .filter((s) => !ids.has(s.id) && s.kind !== 'eraser')
          .map((s) => selectionBox([s])!);
    },
    { capture: true, signal },
  );
  function move(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return;
    let p = point(e);
    if (snap() && drag.handle === 'move' && (p.x !== drag.start.x || p.y !== drag.start.y)) {
      const result = snapMove(
        drag.box,
        { x: p.x - drag.start.x, y: p.y - drag.start.y },
        targets,
        zoom(),
      );
      guides = result.guides;
      p = { x: drag.start.x + result.offset.x, y: drag.start.y + result.offset.y };
    } else guides = {};
    preview =
      p.x === drag.start.x && p.y === drag.start.y
        ? null
        : transform(drag.source, ids, gestureMatrix(drag.box, drag.handle, drag.start, p));
    dirty();
  }
  canvas.addEventListener('pointermove', move, { signal });
  canvas.addEventListener(
    'pointerup',
    (e) => {
      if (drag?.pointer !== e.pointerId) return;
      move(e);
      const next = preview;
      const base = drag.source;
      cancel();
      if (next) commit(next, base);
    },
    { signal },
  );
  for (const type of ['lostpointercapture', 'pointercancel'] as const)
    canvas.addEventListener(
      type,
      (e) => {
        if (drag?.pointer === e.pointerId) cancel();
      },
      { signal },
    );
  window.addEventListener('blur', cancel, { signal });
  window.addEventListener(
    'keydown',
    (e) => {
      if (!enabled || !editorKey(e)) return;
      if (e.key === 'Escape') {
        cancel();
        select([]);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      const shortcut: Record<string, Command> = {
        c: 'Copy',
        v: 'Paste',
        d: 'Duplicate',
        g: e.shiftKey ? 'Ungroup' : 'Group',
      };
      const action = mod
        ? shortcut[e.key.toLowerCase()]
        : e.key === 'Delete' || e.key === 'Backspace'
          ? 'Delete'
          : undefined;
      if (action && (ids.size || (action === 'Paste' && clipboard.length))) {
        e.preventDefault();
        command(action);
      }
    },
    { signal },
  );
  return {
    command,
    get guides() {
      return guides;
    },
    sync,
    cancel,
    get preview() {
      return preview;
    },
    get box() {
      return enabled ? editBox(preview ?? getScene()) : null;
    },
    enable(value: boolean) {
      if (enabled === value) return;
      enabled = value;
      cancel();
      select([]);
    },
    dispose() {
      listeners.abort();
      cancel();
    },
  };
}

/** Handle size is specified in CSS pixels and divided by zoom to remain usable at any scale. */
export function drawSelection(ctx: CanvasRenderingContext2D, box: Box | null, zoom: number) {
  if (!box) return;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1 / zoom;
  ctx.strokeStyle = '#8862d6';
  ctx.fillStyle = 'white';
  ctx.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
  const points = handles(box, zoom),
    rotate = points[4]!;
  ctx.beginPath();
  ctx.moveTo(rotate.x, box.top);
  ctx.lineTo(rotate.x, rotate.y);
  ctx.stroke();
  for (const [i, p] of points.entries()) {
    const r = 4 / zoom;
    ctx.beginPath();
    if (i === 4) ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    else ctx.rect(p.x - r, p.y - r, 2 * r, 2 * r);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
