import { useCallback, useEffect, useRef, useState } from 'react';
import { fitCamera, home, panBy, zoomAt } from './engine/navigation';
import { selectionBox } from './engine/picking';
import type { Scene } from './engine/scene';

/** Share one camera across DOM and canvas. Hand drags accumulate CSS-pixel deltas independently of zoom. */
export function useNavigation(scene: Scene, hand: boolean) {
  const area = useRef<HTMLElement>(null);
  const [camera, setCamera] = useState(home);
  const step = useCallback(
    (amount: number) => setCamera((c) => zoomAt(c, c.scale + amount, { x: 0, y: 0 })),
    [],
  );
  const pan = useCallback((x: number, y: number) => setCamera((c) => panBy(c, x, y)), []);
  const reset = useCallback(() => setCamera(home), []);
  const fit = useCallback(() => {
    const surface = area.current;
    if (!surface) return;
    const rect = surface.getBoundingClientRect();
    const boxes = [selectionBox(scene.elements)].filter((b) => b !== null);
    const map = surface.querySelector('.map')?.getBoundingClientRect();
    if (map) {
      const x = rect.left + rect.width / 2 + camera.pan.x,
        y = rect.top + rect.height / 2 + camera.pan.y;
      boxes.push({
        left: (map.left - x) / camera.scale,
        right: (map.right - x) / camera.scale,
        top: (map.top - y) / camera.scale,
        bottom: (map.bottom - y) / camera.scale,
      });
    }
    const box = boxes.reduce<(typeof boxes)[number] | null>(
      (a, b) =>
        a
          ? {
              left: Math.min(a.left, b.left),
              right: Math.max(a.right, b.right),
              top: Math.min(a.top, b.top),
              bottom: Math.max(a.bottom, b.bottom),
            }
          : b,
      null,
    );
    setCamera(fitCamera(box, rect.width, rect.height));
  }, [scene, camera]);
  useEffect(() => {
    const surface = area.current,
      studio = surface?.parentElement;
    if (!surface || !studio) return;
    const listeners = new AbortController(),
      signal = listeners.signal;
    const canvas = studio.querySelector('canvas');
    if (!canvas) return;
    let active: { id: number; x: number; y: number } | null = null;
    function release() {
      const id = active?.id;
      active = null;
      if (id !== undefined && canvas?.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!hand || !e.isPrimary || e.button !== 0 || active) return;
        active = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
      },
      { signal },
    );
    function move(e: PointerEvent) {
      if (active?.id !== e.pointerId) return;
      pan(e.clientX - active.x, e.clientY - active.y);
      active.x = e.clientX;
      active.y = e.clientY;
    }
    canvas.addEventListener('pointermove', move, { signal });
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (active?.id === e.pointerId) {
          move(e);
          release();
        }
      },
      { signal },
    );
    for (const type of ['pointercancel', 'lostpointercapture'] as const)
      canvas.addEventListener(
        type,
        (e) => {
          if (active?.id === e.pointerId) release();
        },
        { signal },
      );
    window.addEventListener('blur', release, { signal });
    studio.addEventListener(
      'wheel',
      (e) => {
        if (!(e.target instanceof Element) || !e.target.closest('.viewport')) return;
        e.preventDefault();
        const rect = surface.getBoundingClientRect(),
          anchor = {
            x: e.clientX - rect.left - rect.width / 2,
            y: e.clientY - rect.top - rect.height / 2,
          };
        // Wheel delta units may be CSS pixels, text lines or pages.
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1;
        setCamera((c) => zoomAt(c, c.scale * Math.exp(-e.deltaY * unit * 0.002), anchor));
      },
      { passive: false, signal },
    );
    return () => {
      listeners.abort();
      release();
    };
  }, [hand, pan]);
  return { area, camera, pan, step, fit, reset };
}
