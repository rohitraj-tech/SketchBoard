import { SafeSession, snapshot } from '../src/safe/session';
import { archive } from '../src/safe/store';
import {
  parseFile,
  backupJson,
  documentJson,
  automaticLimit,
  checkpointLimit,
} from '../src/safe/format';
import { initialBoard } from '../src/history';
import { sampleScene } from '../src/engine/scene';

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
const named = (title: string) => snapshot({ ...initialBoard, title });
/** Browser-only fault harness. Monkey patches are confined to one isolated Playwright page. */
export async function scenario(which: string) {
  const name = 'recovery-' + crypto.randomUUID();
  let s = await SafeSession.open(name);
  const current = () => s.read().history.present;
  const rows = () => s.revisions();
  const reopen = async () => {
    await s.close();
    s = await SafeSession.open(name);
  };
  const edit = (title: string) => s.dispatch({ type: 'edit', patch: { title } });
  const head = async () => (await archive(s.db)).head;
  const abortWrite = async (run: () => Promise<unknown>) => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof original>) {
      const request = original.apply(this, args);
      if (this.name === 'meta') this.transaction.abort();
      return request;
    };
    try {
      await run();
    } finally {
      IDBObjectStore.prototype.put = original;
    }
  };
  try {
    switch (which) {
      case 'fresh database':
        check((await rows()).length === 1 && (await head()) === 1, 'Initial commit missing');
        break;
      case 'field reload':
        edit('Recovered');
        await reopen();
        check(current().title === 'Recovered', 'Field lost');
        break;
      case 'shape reload':
        s.dispatch({ type: 'draw', shape: sampleScene.elements[0]! });
        await reopen();
        check(current().scene.elements[0]?.id === 'sample-box', 'Shape lost');
        break;
      case 'rapid saves':
        for (let i = 0; i < 12; i++) edit(String(i));
        await reopen();
        check(current().title === '11' && (await rows()).length === 13, 'Queue reordered');
        break;
      case 'undo reload':
        edit('A');
        edit('B');
        s.dispatch({ type: 'undo' });
        await reopen();
        check(current().title === 'A', 'Undo lost');
        break;
      case 'redo reload':
        edit('A');
        s.dispatch({ type: 'undo' });
        s.dispatch({ type: 'redo' });
        await reopen();
        check(current().title === 'A', 'Redo lost');
        break;
      case 'named checkpoint':
        await s.checkpoint('Release');
        await reopen();
        check((await rows()).at(-1)?.name === 'Release', 'Missing label');
        break;
      case 'invalid checkpoint': {
        let rejected = false;
        try {
          await s.checkpoint('  ');
        } catch {
          rejected = true;
        }
        check(rejected && (await head()) === 1, 'Invalid name accepted');
        break;
      }
      case 'read-only preview': {
        edit('Live');
        await rows();
        const before = await head();
        const old = (await rows())[0]!;
        check(
          old.board.title !== current().title && (await head()) === before,
          'Preview mutated head',
        );
        break;
      }
      case 'restore old revision': {
        edit('New');
        await rows();
        const before = await head();
        await s.replace([named('Product strategy')], 'restore');
        check(
          (await head()) > before &&
            current().title === initialBoard.title &&
            (await rows()).some((r) => r.board.title === 'New'),
          'Destructive restore',
        );
        break;
      }
      case 'restore identical revision':
        await s.replace([snapshot(current())], 'restore');
        check((await head()) === 3, 'Restore reused pointer');
        break;
      case 'pre-restore checkpoint':
        edit('Last good');
        await s.replace([named('Old')], 'restore');
        check(
          (await rows()).at(-2)?.board.title === 'Last good' &&
            (await rows()).at(-2)?.name === 'Before restore',
          'Missing protection',
        );
        break;
      case 'clear checkpoint':
        s.dispatch({ type: 'edit', patch: { scene: sampleScene } });
        s.dispatch({
          type: 'edit',
          patch: { scene: { version: 1, elements: [] }, example: false },
        });
        await rows();
        check(
          (await rows()).at(-2)?.board.scene.elements.length === 3 && !current().example,
          'Clear lost recovery',
        );
        break;
      case 'eraser checkpoint':
        s.dispatch({
          type: 'draw',
          shape: {
            id: 'e',
            kind: 'eraser',
            start: { x: 0, y: 0 },
            end: { x: 0, y: 0 },
            points: [{ x: 0, y: 0 }],
          },
        });
        await rows();
        check((await rows()).at(-2)?.name === 'Before edit', 'Missing eraser protection');
        break;
      case 'JSON import':
        await s.replace(parseFile(documentJson({ ...initialBoard, title: 'Import' })), 'import');
        await reopen();
        check(current().title === 'Import', 'Import lost');
        break;
      case 'archive import':
        await s.replace(
          parseFile(backupJson([{ ...named('First'), name: 'Named' }, named('Second')])),
          'import',
        );
        await reopen();
        check(
          current().title === 'Second' && (await rows()).some((r) => r.name === 'Named'),
          'Archive metadata lost',
        );
        break;
      case 'automatic retention':
        await s.replace(
          Array.from({ length: automaticLimit + 5 }, (_, i) => named(String(i))),
          'import',
        );
        check(
          (await rows()).filter((r) => !r.name).length === automaticLimit,
          'Unbounded autosaves',
        );
        break;
      case 'checkpoint retention':
        for (let i = 0; i < checkpointLimit + 1; i++) await s.checkpoint('C' + i);
        check(
          (await rows()).filter((r) => r.name).length === checkpointLimit &&
            !(await rows()).some((r) => r.name === 'C0'),
          'Incorrect checkpoint pruning',
        );
        break;
      case 'protected head':
        await s.replace(
          Array.from({ length: checkpointLimit + 3 }, (_, i) => ({
            ...named(String(i)),
            name: 'C' + i,
          })),
          'import',
        );
        await reopen();
        check(
          current().title === String(checkpointLimit + 2) &&
            (await rows()).some((r) => r.name === 'Before import'),
          'Head or safety checkpoint pruned',
        );
        break;
      case 'transaction abort':
        await abortWrite(async () => {
          edit('Pending');
          await rows();
        });
        check(
          s.read().status === 'Save failed' && (await head()) === 1 && (await rows()).length === 1,
          'Partial write',
        );
        break;
      case 'failed clear rollback':
        await abortWrite(async () => {
          s.dispatch({
            type: 'edit',
            patch: { example: false, scene: { version: 1, elements: [] } },
          });
          await rows();
        });
        check(
          current().example && (await rows()).length === 1 && s.read().status === 'Save failed',
          'Failed clear changed board',
        );
        break;
      case 'transient failure retry':
        await abortWrite(async () => {
          edit('Retry');
          await rows();
        });
        await s.retry();
        await reopen();
        check(current().title === 'Retry', 'Retry lost edit');
        break;
      case 'stale tab conflict': {
        const other = await SafeSession.open(name);
        try {
          edit('Winner');
          await rows();
          other.dispatch({ type: 'edit', patch: { title: 'Stale' } });
          await other.revisions();
          check(
            other.read().status === 'Save failed' &&
              (await rows()).at(-1)?.board.title === 'Winner',
            'Stale writer won',
          );
        } finally {
          await other.close();
        }
        break;
      }
      case 'save indication':
        edit('Pending');
        check(s.read().status === 'Saving', 'Premature saved status');
        await rows();
        check(s.read().status === 'Saved', 'Commit not acknowledged');
        break;
      case 'corrupt pointer':
      case 'corrupt head data': {
        edit('Fallback');
        await rows();
        edit('Current');
        await rows();
        const id = await head();
        const tx = s.db.transaction(['meta', 'revisions'], 'readwrite');
        if (which === 'corrupt pointer') tx.objectStore('meta').put(9000, 'head');
        else
          tx.objectStore('revisions').put({ id, bucket: 'auto', board: null, time: 0, name: '' });
        await new Promise<void>((ok, fail) => {
          tx.oncomplete = () => ok();
          tx.onabort = () => fail(tx.error);
        });
        await reopen();
        check(
          current().title === (which === 'corrupt pointer' ? 'Current' : 'Fallback') &&
            (await rows()).at(-1)?.name.startsWith('Recovered'),
          'No valid fallback',
        );
        break;
      }
      case 'offline commit':
        edit('Offline');
        await reopen();
        check(current().title === 'Offline', 'Offline save lost');
        break;
      case 'malformed import':
      case 'unsupported version':
      case 'invalid archive member': {
        let rejected = false;
        const raw =
          which === 'malformed import'
            ? '{'
            : which === 'unsupported version'
              ? documentJson(initialBoard).replace('"version":1', '"version":8')
              : JSON.stringify({
                  format: 'SafeCanvas',
                  version: 1,
                  revisions: [named('valid'), { board: null }],
                });
        try {
          await s.replace(parseFile(raw), 'import');
        } catch {
          rejected = true;
        }
        check(
          rejected && (await head()) === 1 && current().title === initialBoard.title,
          'Invalid import mutated board',
        );
        break;
      }
      default:
        throw Error('Unknown test scenario ' + which);
    }
  } finally {
    await s.close();
    indexedDB.deleteDatabase(name);
  }
}
export async function benchmark() {
  const s = await SafeSession.open('bench-' + crypto.randomUUID()),
    save: number[] = [],
    restore: number[] = [];
  try {
    for (let i = 0; i < 30; i++) {
      const elements = Array.from({ length: 500 }, (_, k) => ({
        ...sampleScene.elements[0]!,
        id: String(k),
        start: { x: k + i, y: k },
      }));
      const start = performance.now();
      s.dispatch({ type: 'edit', patch: { scene: { version: 1, elements } } });
      await new Promise<void>((ok, fail) => {
        const done = s.subscribe(() => {
          if (s.read().status === 'Saving') return;
          done();
          if (s.read().status === 'Saved') ok();
          else fail(Error(s.read().message));
        });
      });
      save.push(performance.now() - start);
      const before = performance.now();
      const old = (await s.revisions()).find((r) => r.board.scene.elements.length === 500)!;
      await s.replace([snapshot(old.board)], 'restore');
      check(s.read().status === 'Saved', 'Restore failed');
      restore.push(performance.now() - before);
    }
    const p95 = (a: number[]) => a.toSorted((x, y) => x - y)[Math.ceil(a.length * 0.95) - 1];
    return { samples: save.length, save: p95(save), restore: p95(restore) };
  } finally {
    const name = s.db.name;
    await s.close();
    indexedDB.deleteDatabase(name);
  }
}
