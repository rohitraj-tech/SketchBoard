import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
import type { BoardPage } from '@sketchboard/shared';
type User = { id: string; displayName: string; email: string };

/** Account dashboard manages server boards; the separate local editor retains its own SafeCanvas data. */
export function Dashboard({
  onClose,
  onOpen,
}: {
  onClose: () => void;
  onOpen: (boardId: string, userId: string) => void;
}) {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [register, setRegister] = useState(false);
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [displayName, setDisplayName] = useState('');
  const [boards, setBoards] = useState<BoardPage['items']>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [title, setTitle] = useState('');
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [share, setShare] = useState(''),
    [recipient, setRecipient] = useState(''),
    [role, setRole] = useState<'editor' | 'viewer'>('viewer');
  const list = useCallback(async () => {
    const result = await api<BoardPage>('/boards');
    setBoards(result.items);
    setCursor(result.nextCursor);
  }, []);
  useEffect(() => {
    let active = true;
    // Try refresh on a new browser tab when the access cookie has expired.
    api<{ user: User }>('/auth/me')
      .catch(async (error: unknown) => {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        await api('/auth/refresh', 'POST', {});
        return api<{ user: User }>('/auth/me');
      })
      .then(async (result) => {
        if (active) {
          setUser(result.user);
          await list();
        }
      })
      .catch((error: unknown) => {
        if (active && (!(error instanceof ApiError) || error.status !== 401))
          setError(error instanceof Error ? error.message : 'Could not load account.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [list]);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  }
  const mutate = (id: string, action: string, method: string, body: unknown) =>
    run(async () => {
      await api('/boards/' + id + action, method, body);
      await list();
    });
  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <strong>
          SketchBoard <span>/ Boards</span>
        </strong>
        <button onClick={onClose}>Open local canvas</button>
      </header>
      <main className="dashboard-content">
        {loading ? (
          <p role="status">Loading account…</p>
        ) : !user ? (
          <section className="auth-card">
            <p className="dash-eyebrow">YOUR WORKSPACE</p>
            <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
            <p>Manage your boards and collaborators.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const result = await api<{ user: User }>(
                    '/auth/' + (register ? 'register' : 'login'),
                    'POST',
                    register ? { email, password, displayName } : { email, password },
                  );
                  setPassword('');
                  setUser(result.user);
                  await list();
                });
              }}
            >
              {register && (
                <label>
                  Name
                  <input
                    required
                    maxLength={100}
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </label>
              )}
              <label>
                Email
                <input
                  required
                  type="email"
                  maxLength={320}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label>
                Password
                <input
                  required
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete={register ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button className="primary" disabled={busy}>
                {register ? 'Create account' : 'Sign in'}
              </button>
            </form>
            <button
              className="link-button"
              onClick={() => {
                setError('');
                setRegister(!register);
              }}
            >
              {register ? 'Already have an account? Sign in' : 'New here? Create an account'}
            </button>
          </section>
        ) : (
          <>
            <div className="dashboard-heading">
              <div>
                <p className="dash-eyebrow">YOUR WORKSPACE</p>
                <h1>Boards</h1>
                <p>Welcome back, {user.displayName}.</p>
              </div>
              <button
                onClick={() =>
                  void run(async () => {
                    await api('/auth/logout', 'POST', {});
                    setUser(null);
                    setBoards([]);
                  })
                }
              >
                Sign out
              </button>
            </div>
            <form
              className="create-board"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await api('/boards', 'POST', { title });
                  setTitle('');
                  await list();
                });
              }}
            >
              <label>
                New board name
                <input
                  maxLength={200}
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Untitled board"
                />
              </label>
              <button className="primary" disabled={busy}>
                Create board
              </button>
            </form>
            <p className="dashboard-note">
              Server boards are managed here. Your local canvas remains available separately.
            </p>
            {boards.length === 0 ? (
              <div className="board-empty">No boards yet. Create one to get started.</div>
            ) : (
              <div className="board-grid">
                {boards.map((board) => (
                  <article className="board-card" key={board.id}>
                    <div className="board-art">
                      <span>✳</span>
                    </div>
                    <div className="board-card-content">
                      <h2>{board.title}</h2>
                      <p>
                        {board.role} · Updated {new Date(board.updatedAt).toLocaleDateString()}
                      </p>
                      <div className="board-actions">
                        <button onClick={() => onOpen(board.id, user.id)}>Open board</button>
                        {(board.role === 'owner' || board.role === 'editor') && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              const next = window.prompt('Rename board', board.title);
                              if (next?.trim()) mutate(board.id, '', 'PATCH', { title: next });
                            }}
                          >
                            Rename
                          </button>
                        )}
                        <button
                          disabled={busy}
                          onClick={() => mutate(board.id, '/duplicate', 'POST', {})}
                        >
                          Duplicate
                        </button>
                        {board.role === 'owner' && (
                          <>
                            <button onClick={() => setShare(share === board.id ? '' : board.id)}>
                              Share
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => {
                                if (window.confirm('Delete this board and its memberships?'))
                                  mutate(board.id, '', 'DELETE', {});
                              }}
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                      {share === board.id && (
                        <form
                          className="share-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void run(async () => {
                              await api('/boards/' + board.id + '/share', 'POST', {
                                email: recipient,
                                role,
                              });
                              setRecipient('');
                              setShare('');
                            });
                          }}
                        >
                          <label>
                            Collaborator email
                            <input
                              type="email"
                              required
                              value={recipient}
                              onChange={(e) => setRecipient(e.target.value)}
                            />
                          </label>
                          <label>
                            Permission
                            <select
                              value={role}
                              onChange={(e) => setRole(e.target.value as 'viewer' | 'editor')}
                            >
                              <option value="viewer">Viewer</option>
                              <option value="editor">Editor</option>
                            </select>
                          </label>
                          <button disabled={busy}>Share board</button>
                        </form>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
            {cursor && (
              <button
                onClick={() =>
                  void run(async () => {
                    const result = await api<BoardPage>(
                      '/boards?before=' + encodeURIComponent(cursor),
                    );
                    setBoards([...boards, ...result.items]);
                    setCursor(result.nextCursor);
                  })
                }
              >
                Load more
              </button>
            )}
          </>
        )}
        {error && (
          <p className="dash-error" role="alert">
            {error}
          </p>
        )}
      </main>
    </div>
  );
}
