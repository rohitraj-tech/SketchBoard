import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { DrawingCanvas } from '../DrawingCanvas';
import { DoctorPanel } from '../doctor/DoctorPanel';
import { Control } from '../Control';
import { ToolProperties } from '../ToolProperties';
import { useNavigation } from '../useNavigation';
import { defaultInk, type Draft, type Scene } from '../engine/scene';
import type { Tool } from '../engine/input';
import type { SelectionPort } from '../engine/selection';
import { Collaboration } from './connection';
import {
  ArrowUpRight,
  Circle,
  Diamond,
  Eraser,
  Hand,
  Minus,
  MousePointer2,
  PenLine,
  Plus,
  Square,
  Type,
  Undo2,
} from 'lucide-react';

/** Board-specific editor reuses the canvas engine while keeping shared history separate from SafeCanvas. */
export function CollaborativeBoard({
  boardId,
  userId,
  onClose,
}: {
  boardId: string;
  userId: string;
  onClose: () => void;
}) {
  const [session, setSession] = useState<Collaboration | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true,
      opened: Collaboration | undefined;
    void Collaboration.open(boardId, userId).then(
      (s) => {
        opened = s;
        if (active) setSession(s);
        else s.close();
      },
      (e) => {
        if (active) setError(String(e));
      },
    );
    return () => {
      active = false;
      opened?.close();
    };
  }, [boardId, userId]);
  if (error)
    return (
      <main className="fallback" role="alert">
        {error}
        <button onClick={onClose}>Back</button>
      </main>
    );
  if (!session)
    return (
      <main className="fallback" role="status">
        Opening shared board…
      </main>
    );
  return <BoardEditor session={session} onClose={onClose} />;
}
function BoardEditor({ session, onClose }: { session: Collaboration; onClose: () => void }) {
  const state = useSyncExternalStore(session.subscribe, session.read);
  const [tool, setTool] = useState<Tool>('select'),
    [settings, setSettings] = useState({ ink: defaultInk, text: 'Text' }),
    [count, setCount] = useState(0);
  const port = useRef<SelectionPort | null>(null);
  const { area, camera, step, reset } = useNavigation(state.scene, tool === 'hand');
  const commit = useCallback(
    (draft: Draft) =>
      session.submit({
        version: 1,
        elements: [...session.read().scene.elements, { ...draft, id: crypto.randomUUID() }],
      }),
    [session],
  );
  const edit = useCallback((scene: Scene, base: Scene) => session.submit(scene, base), [session]);
  const lastCursor = useRef(0);
  const writable = state.role !== 'viewer' && state.ready;
  return (
    <main
      className="studio"
      data-theme="light"
      data-paper="neutral"
      data-grid="true"
      onPointerMoveCapture={(event) => {
        if (
          !(event.target instanceof Element) ||
          !event.target.closest('.viewport') ||
          !area.current
        )
          return;
        const now = performance.now();
        if (now - lastCursor.current < 50) return;
        lastCursor.current = now;
        const box = area.current.getBoundingClientRect();
        session.cursor(
          (event.clientX - box.left - box.width / 2 - camera.pan.x) / camera.scale,
          (event.clientY - box.top - box.height / 2 - camera.pan.y) / camera.scale,
        );
      }}
    >
      <header>
        <div className="identity">
          <button className="menu-trigger" onClick={onClose} aria-label="Back to boards">
            ←
          </button>
          <b className="brand">SketchBoard / Shared board</b>
        </div>
        <div className="team">
          <span className="status" role="status">
            {state.status} · {state.pending} pending
          </span>
          <span>
            {state.participants.length
              ? state.participants.map((p) => (
                  <span key={p.id} style={{ color: p.color }}>
                    ● {p.name}{' '}
                  </span>
                ))
              : 'No collaborators'}
          </span>
        </div>
      </header>
      <nav className="toolbar surface" aria-label="Drawing tools">
        <Control label="Select" pressed={tool === 'select'} onClick={() => setTool('select')}>
          <MousePointer2 />
        </Control>
        <Control label="Hand" pressed={tool === 'hand'} onClick={() => setTool('hand')}>
          <Hand />
        </Control>
        {(
          [
            [Square, 'Rectangle', 'rectangle'],
            [Circle, 'Ellipse', 'ellipse'],
            [Diamond, 'Diamond', 'diamond'],
            [Minus, 'Line', 'line'],
            [ArrowUpRight, 'Arrow', 'arrow'],
            [PenLine, 'Pencil', 'pencil'],
            [Type, 'Text', 'text'],
            [Eraser, 'Eraser', 'eraser'],
          ] as const
        ).map(([Icon, label, kind]) => (
          <Control
            key={kind}
            label={label}
            unavailable={!writable}
            pressed={tool === kind}
            onClick={() => setTool(kind)}
          >
            <Icon />
          </Control>
        ))}
      </nav>
      <section
        ref={area}
        className="viewport board-area"
        aria-label="Whiteboard canvas"
        data-panel="true"
      />
      <DrawingCanvas
        scene={state.scene}
        camera={camera}
        snap={false}
        tool={writable ? tool : 'hand'}
        dark={false}
        panel={true}
        onCommit={commit}
        settings={settings}
        edit={edit}
        notify={setCount}
        port={port}
      />
      <DoctorPanel
        scene={state.scene}
        camera={camera}
        panel={true}
        apply={edit}
        disabled={!writable || state.pending > 0}
      />
      <div className="viewport cursors" data-panel="true" aria-hidden="true">
        {state.cursors
          .filter((c) => state.participants.some((p) => p.id === c.participant?.id))
          .map((c) => (
            <span
              key={c.participant?.id}
              style={{
                left: `calc(50% + ${camera.pan.x + c.x * camera.scale}px)`,
                top: `calc(50% + ${camera.pan.y + c.y * camera.scale}px)`,
                color: c.participant?.color,
              }}
            >
              ▲ {c.participant?.name}
            </span>
          ))}
      </div>
      <aside className="inspector surface">
        <div className="section-head">
          <b>{count ? count + ' selected' : 'Shared board'}</b>
        </div>
        {tool !== 'select' && tool !== 'hand' && (
          <ToolProperties tool={tool} settings={settings} change={setSettings} />
        )}
        {count > 0 && writable && (
          <div className="properties selection-actions">
            {(['Duplicate', 'Delete'] as const).map((action) => (
              <button key={action} onClick={() => port.current?.command(action)}>
                {action}
              </button>
            ))}
          </div>
        )}
        <div className="properties">
          <p>Permission: {state.role}</p>
          <p>Participants: {state.participants.map((p) => p.name).join(', ') || 'none'}</p>
          {state.conflicts.map((c) => (
            <div className="conflict" key={c.operation.operationId}>
              <b>Rejected local edit</b>
              <p>{c.reason}</p>
              <textarea
                readOnly
                aria-label="Rejected operation"
                value={JSON.stringify(c.operation, null, 2)}
              />
              <button onClick={() => session.discard(c.operation.operationId)}>Dismiss</button>
            </div>
          ))}
        </div>
      </aside>
      <footer>
        <div className="surface group">
          <Control label="Zoom out" onClick={() => step(-0.1)}>
            <Minus />
          </Control>
          <button className="zoom" onClick={reset} aria-label="Reset zoom">
            {Math.round(camera.scale * 100)}%
          </button>
          <Control label="Zoom in" onClick={() => step(0.1)}>
            <Plus />
          </Control>
          <Control
            label="Collaborative undo"
            unavailable={!writable || state.pending > 0}
            onClick={() => session.undo()}
          >
            <Undo2 />
          </Control>
        </div>
      </footer>
    </main>
  );
}
