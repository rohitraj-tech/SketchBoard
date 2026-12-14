import { useLayoutEffect, useRef } from 'react';
import { mountCanvas } from './engine/canvas';
import type { Camera } from './engine/navigation';
import type { SelectionPort } from './engine/selection';
import type { RefObject } from 'react';
import type { Tool } from './engine/input';
import type { Scene } from './engine/scene';
import type { Draft } from './engine/scene';
import type { ToolSettings } from './engine/gesture';

/** React supplies document snapshots. Native pointer previews and frame scheduling stay inside the engine. */
export function DrawingCanvas({
  scene,
  camera,
  snap,
  tool,
  dark,
  panel,
  onCommit,
  settings,
  edit,
  notify,
  port,
}: {
  scene: Scene;
  camera: Camera;
  snap: boolean;
  tool: Tool;
  dark: boolean;
  panel: boolean;
  onCommit: (draft: Draft) => void;
  settings: ToolSettings;
  edit: (scene: Scene, base: Scene) => void;
  notify: (count: number) => void;
  port: RefObject<SelectionPort | null>;
}) {
  const element = useRef<HTMLCanvasElement>(null);
  const stats = useRef<HTMLOutputElement>(null);
  const engine = useRef<ReturnType<typeof mountCanvas> | null>(null);
  const callbacks = useRef({ onCommit, edit, notify });
  callbacks.current = { onCommit, edit, notify };
  useLayoutEffect(() => {
    if (!element.current) return;
    let lastReport = -Infinity;
    // Keep the native engine and its index mounted when parent callbacks change identity.
    const mounted = mountCanvas(
      element.current,
      (draft) => callbacks.current.onCommit(draft),
      (next, base) => callbacks.current.edit(next, base),
      (count) => callbacks.current.notify(count),
      (metrics) => {
        // Write telemetry without React state: at most four updates per second during gestures.
        const now = performance.now();
        if (now - lastReport < 250 || !stats.current) return;
        lastReport = now;
        stats.current.textContent = `Total: ${metrics.total} | Visible: ${metrics.visible} | Rendered: ${metrics.rendered} | Frame: ${metrics.frameMs.toFixed(2)} ms | Query: ${metrics.queryMs.toFixed(2)} ms | Mode: ${metrics.mode} (${Math.round((metrics.quality ?? 1) * 100)}% quality)`;
      },
    );
    port.current = mounted;
    engine.current = mounted;
    return () => {
      mounted.dispose();
      engine.current = null;
      port.current = null;
    };
  }, [port]);
  useLayoutEffect(() => {
    engine.current?.update(scene, camera, tool, dark, settings, snap);
  }, [scene, camera, tool, dark, onCommit, settings, snap]);
  return (
    <>
      <div className="viewport drawing-layer" data-panel={panel}>
        <canvas
          aria-label="Shape drawing surface"
          ref={element}
          data-hand={tool === 'hand'}
          data-drawing={tool !== 'select'}
        />
      </div>
      <details className="performance-panel">
        <summary>Performance debug</summary>
        <output ref={stats}>Waiting for a frame</output>
      </details>
    </>
  );
}
