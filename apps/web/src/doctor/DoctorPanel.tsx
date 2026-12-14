import { useEffect, useRef, useState } from 'react';
import { render } from '../engine/render';
import { selectionBox } from '../engine/picking';
import type { Scene } from '../engine/scene';
import type { Camera } from '../engine/navigation';
import { inspect, type Issue } from './inspect';

/** Preview is an isolated canvas; rendering it never modifies the user's document. */
function Preview({ scene, ids, label }: { scene: Scene; ids: string[]; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current,
      ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const box =
      selectionBox(scene.elements.filter((s) => ids.includes(s.id))) ??
      selectionBox(scene.elements);
    if (!box) return;
    const zoom = Math.min(
      1.2,
      260 / Math.max(1, box.right - box.left),
      120 / Math.max(1, box.bottom - box.top),
    );
    const origin = {
      x: 150 - ((box.left + box.right) * zoom) / 2,
      y: 80 - ((box.top + box.bottom) * zoom) / 2,
    };
    render(ctx, scene, { origin, zoom }, 1, null, false);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#d34454';
    for (const s of scene.elements.filter((s) => ids.includes(s.id))) {
      const b = selectionBox([s]);
      if (b)
        ctx.strokeRect(
          origin.x + b.left * zoom - 4,
          origin.y + b.top * zoom - 4,
          (b.right - b.left) * zoom + 8,
          (b.bottom - b.top) * zoom + 8,
        );
    }
    ctx.restore();
  }, [scene, ids]);
  return (
    <figure>
      <figcaption>{label}</figcaption>
      <canvas ref={ref} width={300} height={160} aria-label={label + ' preview'} />
    </figure>
  );
}

/** Inspection and previews are read-only. The caller alone commits an approved correction. */
export function DoctorPanel({
  scene,
  camera,
  panel,
  apply,
  disabled = false,
}: {
  scene: Scene;
  camera: Camera;
  panel: boolean;
  apply: (next: Scene, base: Scene) => void;
  disabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    [source, setSource] = useState<Scene | null>(null),
    [semantic, setSemantic] = useState(false),
    [issues, setIssues] = useState<Issue[]>([]),
    [ignored, setIgnored] = useState<Set<string>>(new Set()),
    [active, setActive] = useState<string | null>(null),
    [error, setError] = useState('');
  const selected = issues.find((i) => i.id === active),
    stale = !!source && scene !== source;
  function run() {
    try {
      const found = inspect(scene, semantic);
      setSource(scene);
      setIssues(found);
      setIgnored(new Set());
      setActive(found[0]?.id ?? null);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Inspection failed.');
    }
  }
  return (
    <>
      <button
        className="doctor-launch"
        onClick={() => {
          run();
          dialog.current?.showModal();
        }}
      >
        Inspect diagram
      </button>
      {selected && (
        <div className="viewport doctor-highlights" data-panel={panel} aria-hidden="true">
          {scene.elements
            .filter((s) => selected.elements.includes(s.id))
            .map((s) => {
              const b = selectionBox([s]);
              if (!b) return null;
              return (
                <span
                  key={s.id}
                  style={{
                    left: `calc(50% + ${camera.pan.x + b.left * camera.scale}px)`,
                    top: `calc(50% + ${camera.pan.y + b.top * camera.scale}px)`,
                    width: (b.right - b.left) * camera.scale,
                    height: (b.bottom - b.top) * camera.scale,
                  }}
                />
              );
            })}
        </div>
      )}
      <dialog
        ref={dialog}
        className="doctor-dialog"
        aria-labelledby="doctor-title"
        onClose={() => setActive(null)}
      >
        <div className="section-head">
          <h2 id="doctor-title">Diagram Doctor</h2>
          <button onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <div className="doctor-body">
          <p>Review potential issues before making changes.</p>
          <label className="doctor-mode">
            <input
              type="checkbox"
              checked={semantic}
              onChange={(e) => setSemantic(e.target.checked)}
            />{' '}
            Semantic diagram mode
          </label>
          <button onClick={run}>Inspect again</button>
          {stale && (
            <p role="alert">The diagram changed. Inspect again before applying a suggestion.</p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="doctor-list">
            {issues
              .filter((i) => !ignored.has(i.id))
              .map((i) => (
                <button key={i.id} aria-pressed={i.id === active} onClick={() => setActive(i.id)}>
                  {i.explanation}
                </button>
              ))}
          </div>
          {!issues.filter((i) => !ignored.has(i.id)).length && !error && (
            <p>No issues found with the selected rules.</p>
          )}
          {selected && !ignored.has(selected.id) && source && (
            <section>
              <h3>Suggested correction</h3>
              <p>{selected.suggestion}</p>
              <div className="doctor-previews">
                <Preview scene={source} ids={selected.elements} label="Before" />
                {selected.corrected && (
                  <Preview scene={selected.corrected} ids={selected.elements} label="After" />
                )}
              </div>
              <button
                disabled={!selected.corrected || stale || disabled}
                onClick={() => {
                  if (selected.corrected && !stale) {
                    apply(selected.corrected, source);
                    setActive(null);
                  }
                }}
              >
                Apply correction
              </button>
              <button
                onClick={() => {
                  setIgnored(new Set([...ignored, selected.id]));
                  setActive(null);
                }}
              >
                Ignore issue
              </button>
            </section>
          )}
        </div>
      </dialog>
    </>
  );
}
