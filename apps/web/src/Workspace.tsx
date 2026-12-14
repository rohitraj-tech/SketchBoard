import { useCallback, useEffect, useRef, useState } from 'react';
import { DrawingCanvas } from './DrawingCanvas';
import { commands, type SelectionPort } from './engine/selection';
import type { Scene } from './engine/scene';
import type { Tool } from './engine/input';
import { defaultInk, type Draft } from './engine/scene';
import { ToolProperties } from './ToolProperties';
import { emptyScene, sampleScene } from './engine/scene';
import {
  ArrowUpRight,
  Circle,
  CircleHelp,
  Diamond,
  Eraser,
  Grid2X2,
  Keyboard,
  Layers3,
  Menu,
  Minus,
  Moon,
  MousePointer2,
  PanelRight,
  PenLine,
  Plus,
  Redo2,
  SlidersHorizontal,
  Square,
  Sun,
  Type,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { Diagram } from './Diagram';
import { Control } from './Control';
import { branches, useBoard } from './useBoard';

/** Compose document controls around a scrollable viewport. Native dialogs manage focus and Escape. */
export default function Workspace() {
  const [history, dispatch] = useBoard();
  const board = history.present;
  const port = useRef<SelectionPort | null>(null);
  const [count, setCount] = useState(0);
  const edit = useCallback(
    (scene: Scene) => dispatch({ type: 'edit', patch: { scene } }),
    [dispatch],
  );
  const [tool, setTool] = useState<Tool>('select');
  const [settings, setSettings] = useState({ ink: defaultInk, text: 'Text' });
  const commit = useCallback(
    (draft: Draft) => dispatch({ type: 'draw', shape: { ...draft, id: crypto.randomUUID() } }),
    [dispatch],
  );
  const [dark, setDark] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState(() => window.matchMedia('(min-width: 900px)').matches);
  const dialog = useRef<HTMLDialogElement>(null);
  const menuArea = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const node = board.example ? selected : null;
  const changeZoom = (step: number) =>
    setZoom((value) => Math.max(50, Math.min(150, value + step)));
  useEffect(() => {
    function key(event: KeyboardEvent) {
      // Respect text editing, browser shortcuts and native modal keyboard navigation.
      if (
        event.target instanceof HTMLInputElement ||
        dialog.current?.open ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      if (event.key === '?') {
        setMenu(false);
        dialog.current?.showModal();
      }
      if (event.key === 'Escape') {
        if (menu) menuButton.current?.focus();
        setMenu(false);
        setSelected(null);
      }
      if (event.key === '+') changeZoom(10);
      if (event.key === '-') changeZoom(-10);
    }
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !menuArea.current?.contains(event.target)) setMenu(false);
    }
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', dismiss);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', dismiss);
    };
  }, [menu]);
  function toggleExample() {
    const clear = board.example || board.scene.elements.length > 0;
    dispatch({ type: 'edit', patch: { example: !clear, scene: emptyScene } });
    setTool('select');
    setSelected(null);
    setMenu(false);
    menuButton.current?.focus();
  }
  return (
    <main
      className="studio"
      data-theme={dark ? 'dark' : 'light'}
      data-paper={board.paper}
      data-grid={board.grid}
    >
      <header>
        <div className="identity" ref={menuArea}>
          <button
            ref={menuButton}
            className="menu-trigger"
            aria-label="Application menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Menu size={18} />
          </button>
          <b className="brand">
            <Layers3 size={21} />
            SketchBoard
          </b>
          <span className="divider" />
          <span className="board-name">Launch blueprint</span>
          {menu && (
            <div className="dropdown">
              <button onClick={toggleExample}>
                {board.example || board.scene.elements.length ? 'Clear canvas' : 'Load starter map'}
              </button>
              <button
                onClick={() => {
                  dispatch({ type: 'edit', patch: { example: false, scene: sampleScene } });
                  setTool('select');
                  setSelected(null);
                  setMenu(false);
                  menuButton.current?.focus();
                }}
              >
                Load shape sample
              </button>
              <button
                onClick={() => {
                  setMenu(false);
                  menuButton.current?.focus();
                  dialog.current?.showModal();
                }}
              >
                Keyboard shortcuts
              </button>
              {tool === 'select' && (
                <button
                  onClick={() => {
                    port.current?.command('Paste');
                    setMenu(false);
                  }}
                >
                  Paste elements
                </button>
              )}
            </div>
          )}
        </div>
        <div className="team">
          <span className="status">
            <i />
            Local session
          </span>
          <Control label="Collaborators" unavailable>
            <Users />
          </Control>
          <button className="share" disabled>
            Share <ArrowUpRight size={14} />
            <small>Unavailable</small>
          </button>
        </div>
      </header>
      <nav className="toolbar surface" aria-label="Drawing tools">
        <Control
          label="Select"
          pressed={tool === 'select'}
          onClick={() => {
            setTool('select');
            setSelected(null);
          }}
        >
          <MousePointer2 />
        </Control>
        <span className="divider" />
        {(
          [
            [Square, 'Rectangle', 'rectangle'],
            [Circle, 'Ellipse', 'ellipse'],
            [Minus, 'Line', 'line'],
            [Diamond, 'Diamond', 'diamond'],
            [ArrowUpRight, 'Arrow', 'arrow'],
            [PenLine, 'Pencil', 'pencil'],
            [Type, 'Text', 'text'],
            [Eraser, 'Eraser', 'eraser'],
          ] as const
        ).map(([Icon, label, kind]) => (
          <Control
            key={kind}
            label={label}
            pressed={tool === kind}
            onClick={() => {
              setTool(kind);
              if (kind === 'text') setPanel(true);
              setSelected(null);
            }}
          >
            <Icon />
          </Control>
        ))}
      </nav>
      <section className="viewport" aria-label="Whiteboard canvas" data-panel={panel}>
        {board.example ? (
          <Diagram
            selected={node}
            title={board.title}
            zoom={zoom}
            onSelect={(name) => {
              setSelected(name);
              setPanel(true);
            }}
          />
        ) : board.scene.elements.length === 0 && tool === 'select' ? (
          <div className="empty">
            <Layers3 />
            <h1>Empty canvas</h1>
            <button onClick={toggleExample}>Load starter map</button>
          </div>
        ) : null}
      </section>
      <DrawingCanvas
        scene={board.scene}
        zoom={zoom}
        tool={tool}
        dark={dark}
        panel={panel}
        onCommit={commit}
        settings={settings}
        edit={edit}
        notify={setCount}
        port={port}
      />
      <aside className="inspector surface" hidden={!panel} aria-label="Properties">
        <div className="section-head">
          <SlidersHorizontal size={16} />
          <b>Properties</b>
          <Control label="Close properties" onClick={() => setPanel(false)}>
            <X />
          </Control>
        </div>
        {tool !== 'select' ? (
          <ToolProperties tool={tool} settings={settings} change={setSettings} />
        ) : count ? (
          <div className="properties">
            <h2>{count} selected</h2>
            <div className="selection-actions">
              {commands.map((action) => (
                <button key={action} onClick={() => port.current?.command(action)}>
                  {action}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="properties">
            <p className="caption">{node ? 'SELECTION' : 'WORKSPACE'}</p>
            <h2>{node === 'root' ? board.title : (node ?? 'Canvas')}</h2>
            {node ? (
              <>
                {node === 'root' ? (
                  <label>
                    Label
                    <input
                      maxLength={40}
                      value={board.title}
                      onChange={(e) => dispatch({ type: 'edit', patch: { title: e.target.value } })}
                    />
                  </label>
                ) : (
                  <p>{branches.find((branch) => branch.name === node)?.detail}</p>
                )}
                <button className="text-btn" onClick={() => setSelected(null)}>
                  Canvas settings
                </button>
              </>
            ) : (
              <>
                <label>Background</label>
                <div className="swatches">
                  {['neutral', 'sand', 'sage'].map((paper) => (
                    <button
                      key={paper}
                      className={'swatch ' + paper}
                      aria-label={paper + ' background'}
                      aria-pressed={board.paper === paper}
                      onClick={() => dispatch({ type: 'edit', patch: { paper } })}
                    />
                  ))}
                </div>
                <div className="setting">
                  <Grid2X2 size={15} />
                  Dot grid
                  <button
                    role="switch"
                    aria-label="Dot grid"
                    aria-checked={board.grid}
                    onClick={() => dispatch({ type: 'edit', patch: { grid: !board.grid } })}
                  />
                </div>
              </>
            )}
          </div>
        )}
        <div className="appearance">
          <p className="caption">APPEARANCE</p>
          <div>
            {[false, true].map((value) => (
              <button
                key={String(value)}
                aria-pressed={dark === value}
                onClick={() => setDark(value)}
              >
                {value ? <Moon size={14} /> : <Sun size={14} />}
                {value ? 'Dark' : 'Light'}
              </button>
            ))}
          </div>
        </div>
      </aside>
      <footer>
        <div className="bottom-controls">
          <div className="surface group">
            <Control label="Zoom out" unavailable={zoom <= 50} onClick={() => changeZoom(-10)}>
              <Minus />
            </Control>
            <button className="zoom" aria-label="Reset zoom" onClick={() => setZoom(100)}>
              {zoom}%
            </button>
            <Control label="Zoom in" unavailable={zoom >= 150} onClick={() => changeZoom(10)}>
              <Plus />
            </Control>
          </div>
          <div className="surface group">
            <Control
              label="Undo"
              unavailable={!history.past.length}
              onClick={() => dispatch({ type: 'undo' })}
            >
              <Undo2 />
            </Control>
            <Control
              label="Redo"
              unavailable={!history.future.length}
              onClick={() => dispatch({ type: 'redo' })}
            >
              <Redo2 />
            </Control>
          </div>
        </div>
        <div className="surface group">
          <Control label="Properties" pressed={panel} onClick={() => setPanel(!panel)}>
            <PanelRight />
          </Control>
          <Control label="Keyboard shortcuts" onClick={() => dialog.current?.showModal()}>
            <Keyboard />
          </Control>
        </div>
      </footer>
      <dialog ref={dialog} aria-labelledby="shortcut-title">
        <div className="section-head">
          <CircleHelp size={18} />
          <h2 id="shortcut-title">Keyboard shortcuts</h2>
          <Control label="Close shortcuts" onClick={() => dialog.current?.close()}>
            <X />
          </Control>
        </div>
        {[
          ['Zoom in', '+'],
          ['Zoom out', '−'],
          ['Clear selection / close', 'Esc'],
          ['Keyboard shortcuts', '?'],
          ['Toggle element selection', 'Shift + click'],
          ['Copy / paste elements', 'Ctrl or ⌘ + C / V'],
          ['Duplicate elements', 'Ctrl or ⌘ + D'],
          ['Group / ungroup', 'Ctrl or ⌘ + (Shift) G'],
          ['Delete elements', 'Delete'],
        ].map(([action, key]) => (
          <p key={action}>
            {action}
            <kbd>{key}</kbd>
          </p>
        ))}
      </dialog>
    </main>
  );
}
