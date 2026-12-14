import {
  initialBoard,
  initialHistory,
  reduceHistory,
  type Board,
  type Action,
  type History,
} from '../history';
import { archive, append, openStore, RevisionConflict, currentRevision } from './store';
import { validateBoard, type Snapshot } from './format';

export interface SaveState {
  history: History;
  status: 'Saving' | 'Saved' | 'Save failed';
  message: string;
  locked: boolean;
}
export const snapshot = (board: Board, name = ''): Snapshot => ({ board, name, time: Date.now() });
/** One session owns its expected durable head. Ordinary edits are optimistic; destructive changes
 * become visible only after both their safety checkpoint and replacement have committed. */
export class SafeSession {
  private listeners = new Set<() => void>();
  private queue = Promise.resolve();
  private pending = 0;
  private state: SaveState;
  private constructor(
    readonly db: IDBDatabase,
    private head: number,
    board: Board,
  ) {
    this.state = {
      history: { ...initialHistory, present: board },
      status: 'Saved',
      message: '',
      locked: false,
    };
  }
  static async open(name?: string): Promise<SafeSession> {
    const db = await openStore(name);
    try {
      const { head, row: current } = await currentRevision(db);
      if (current) {
        try {
          return new SafeSession(db, head, validateBoard(current.board));
        } catch (error) {
          console.warn('SafeCanvas found an unreadable head revision.', error);
        }
      }
      const { rows } = await archive(db);
      if (!rows.length && !head) {
        try {
          const first = await append(db, 0, [snapshot(initialBoard)]);
          return new SafeSession(db, first, initialBoard);
        } catch (e) {
          if (!(e instanceof RevisionConflict)) throw e;
          db.close();
          return await SafeSession.open(name);
        }
      }
      // Repair by appending a validated copy. Never silently reset a damaged database to an empty board.
      for (const row of rows.toReversed()) {
        let board: Board;
        try {
          board = validateBoard(row.board);
        } catch {
          continue;
        }
        const id = await append(db, head, [snapshot(board, 'Recovered revision ' + row.id)]);
        return new SafeSession(db, id, board);
      }
      throw Error('No readable local revision. Existing records have been preserved.');
    } catch (error) {
      db.close();
      throw error;
    }
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  read = () => this.state;
  private update(patch: Partial<SaveState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }
  private save(entries: Snapshot[], replace?: History) {
    this.pending++;
    this.update({ status: 'Saving', message: '', locked: !!replace });
    const task = this.queue.then(async () => {
      // Never acknowledge a board that this version could not reopen on the next launch.
      for (const entry of entries) validateBoard(entry.board);
      this.head = await append(this.db, this.head, entries, !!replace);
      if (replace) this.update({ history: replace });
    });
    // Keep the queue usable after transient failures. Never advance the expected head on rejection.
    this.queue = task.then(
      () => {
        this.pending--;
        this.update({
          status: this.pending ? 'Saving' : 'Saved',
          message: '',
          locked: replace ? false : this.state.locked,
        });
      },
      (error) => {
        this.pending--;
        this.update({
          status: 'Save failed',
          message:
            error instanceof DOMException && error.name === 'QuotaExceededError'
              ? 'Storage quota exceeded. Export your board, free device space and retry.'
              : error instanceof Error
                ? error.message
                : String(error),
          locked: replace ? false : this.state.locked,
        });
      },
    );
    return this.queue;
  }
  dispatch = (action: Action) => {
    if (this.state.locked) return;
    const prev = this.state.history,
      next = reduceHistory(prev, action);
    if (next === prev) return;
    const a = prev.present,
      b = next.present;
    const destructive =
      (a.example && !b.example) ||
      a.scene.elements.length > b.scene.elements.length ||
      (action.type === 'draw' && action.shape.kind === 'eraser') ||
      (action.type === 'edit' && action.patch.scene && 'example' in action.patch);
    if (destructive) {
      void this.save([snapshot(a, 'Before edit'), snapshot(b)], next);
      return;
    }
    this.update({ history: next });
    void this.save([snapshot(b)]);
  };
  checkpoint = (name: string) => {
    if (this.state.locked) return this.queue;
    const label = name.trim();
    if (!label || label.length > 100) throw Error('Enter a checkpoint name (1–100 characters).');
    return this.save([snapshot(this.state.history.present, label)]);
  };
  retry = () =>
    this.state.locked ? this.queue : this.save([snapshot(this.state.history.present)]);
  replace = (entries: Snapshot[], reason: string) => {
    if (this.state.locked || !entries.length) return this.queue;
    const current = this.state.history,
      board = entries.at(-1)!.board;
    return this.save(
      [snapshot(current.present, 'Before ' + reason), ...entries],
      reduceHistory(current, { type: 'edit', patch: board }),
    );
  };
  async revisions() {
    await this.queue;
    return (await archive(this.db)).rows;
  }
  async close() {
    await this.queue;
    this.db.close();
  }
}
