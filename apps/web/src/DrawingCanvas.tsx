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
  const engine = useRef<ReturnType<typeof mountCanvas> | null>(null);
  useLayoutEffect(() => {
    if (!element.current) return;
    const mounted = mountCanvas(element.current, onCommit, edit, notify);
    port.current = mounted;
    engine.current = mounted;
    return () => {
      mounted.dispose();
      engine.current = null;
      port.current = null;
    };
  }, [onCommit, edit, notify, port]);
  useLayoutEffect(() => {
    engine.current?.update(scene, camera, tool, dark, settings, snap);
  }, [scene, camera, tool, dark, onCommit, settings, snap]);
  return (
    <div className="viewport drawing-layer" data-panel={panel}>
      <canvas
        aria-label="Shape drawing surface"
        ref={element}
        data-hand={tool === 'hand'}
        data-drawing={tool !== 'select'}
      />
    </div>
  );
}
