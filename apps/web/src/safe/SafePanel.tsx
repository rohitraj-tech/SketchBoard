import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  backupJson,
  documentJson,
  maxFileBytes,
  parseFile,
  validateBoard,
  type Revision,
} from './format';
import { download, pngImage, svgImage } from './image';
import { SafeSession, snapshot, type SaveState } from './session';

function readable(row: Revision) {
  try {
    validateBoard(row.board);
    return true;
  } catch {
    return false;
  }
}

/** Preview always renders a separate snapshot. Only an explicit restore/import initiates a write. */
export function SafePanel({
  session,
  state,
  dialog,
}: {
  session: SafeSession;
  state: SaveState;
  dialog: RefObject<HTMLDialogElement | null>;
}) {
  const [rows, setRows] = useState<Revision[]>([]),
    [id, setId] = useState(0),
    [name, setName] = useState(''),
    [problem, setProblem] = useState(''),
    [quota, setQuota] = useState('');
  const file = useRef<HTMLInputElement>(null),
    preview = rows.find((r) => r.id === id);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    session.revisions().then(
      (list) => {
        if (!alive) return;
        const valid = list.filter(readable);
        if (valid.length !== list.length)
          setProblem('Unreadable revisions were excluded from preview and backup.');
        setRows(valid.reverse());
      },
      (e) => {
        if (alive) setProblem(String(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [open, state.status, state.history, session]);
  useEffect(() => {
    let alive = true;
    if (navigator.storage?.estimate && state.status !== 'Saving')
      navigator.storage.estimate().then(
        ({ usage, quota }) => {
          if (alive)
            setQuota(
              quota && (usage ?? 0) / quota >= 0.8
                ? 'Storage is at least 80% full. Download a backup.'
                : '',
            );
        },
        () => {
          if (alive) setQuota('Storage quota estimate unavailable.');
        },
      );
    return () => {
      alive = false;
    };
  }, [open, state.status]);
  async function act(work: () => Promise<void> | void) {
    try {
      setProblem('');
      await work();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  }
  const board = state.history.present;
  return (
    <>
      <button
        className="safe-status"
        aria-label={'SafeCanvas: ' + state.status}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {state.status}
        {quota.startsWith('Storage is') ? ' · Storage low' : ''}
      </button>
      <dialog
        className="safe-panel"
        ref={dialog}
        aria-labelledby="safe-title"
        onClose={() => {
          setOpen(false);
          setId(0);
        }}
      >
        <div className="section-head">
          <h2 id="safe-title">SafeCanvas</h2>
          <button onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <p aria-live="polite">
          {state.status} {state.message}
        </p>
        {(quota || problem) && <p role="alert">{[quota, problem].filter(Boolean).join(' ')}</p>}
        <p>Clearing browser site data removes local recovery history. Keep a portable backup.</p>
        <fieldset disabled={state.locked}>
          <label>
            Checkpoint name
            <input maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button disabled={!name.trim()} onClick={() => void act(() => session.checkpoint(name))}>
            Create checkpoint
          </button>
          <label>
            Revision preview
            <select value={id} onChange={(e) => setId(Number(e.target.value))}>
              <option value={0}>Choose a revision</option>
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  #{r.id} · {r.name || 'Autosave'} · {new Date(r.time).toLocaleString()}
                </option>
              ))}
            </select>
          </label>
          {preview && (
            <>
              <img
                alt={'Preview of revision ' + preview.id}
                src={
                  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgImage(preview.board))
                }
              />
              <button
                onClick={() =>
                  void act(() => session.replace([snapshot(preview.board)], 'restore'))
                }
              >
                Restore as new revision
              </button>
            </>
          )}
          <div className="selection-actions">
            <button
              onClick={() =>
                download(
                  new Blob([documentJson(board)], { type: 'application/json' }),
                  'sketchboard.json',
                )
              }
            >
              Export JSON
            </button>
            <button
              onClick={() =>
                void act(async () =>
                  download(
                    new Blob([backupJson((await session.revisions()).filter(readable))], {
                      type: 'application/json',
                    }),
                    'safecanvas.backup.json',
                  ),
                )
              }
            >
              Portable backup
            </button>
            <button
              onClick={() =>
                void act(() =>
                  download(
                    new Blob([svgImage(board)], { type: 'image/svg+xml' }),
                    'sketchboard.svg',
                  ),
                )
              }
            >
              Export SVG
            </button>
            <button
              onClick={() =>
                void act(async () => download(await pngImage(svgImage(board)), 'sketchboard.png'))
              }
            >
              Export PNG
            </button>
            <button onClick={() => file.current?.click()}>Import JSON or backup</button>
            {state.status === 'Save failed' && (
              <button onClick={() => void session.retry()}>Retry save</button>
            )}
          </div>
          <input
            hidden
            type="file"
            ref={file}
            accept=".json,application/json"
            aria-label="Import file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f)
                void act(async () => {
                  if (f.size > maxFileBytes) throw Error('File exceeds 32 MiB.');
                  const rows = parseFile(await f.text());
                  await session.replace(rows, 'import');
                });
            }}
          />
        </fieldset>
      </dialog>
    </>
  );
}
