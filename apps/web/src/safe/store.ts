import { automaticLimit, checkpointLimit, type Revision, type Snapshot } from './format';

export class RevisionConflict extends Error {
  constructor() {
    super(
      'Another tab saved a newer revision. Export your unsaved board and reload before editing.',
    );
  }
}
/** Schema changes must release old connections or other tabs may block upgrades indefinitely. */
export function openStore(name = 'SketchBoard-SafeCanvas'): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(name, 1);
    let blocked = false;
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('meta');
      db.createObjectStore('revisions', { keyPath: 'id', autoIncrement: true }).createIndex(
        'bucket',
        'bucket',
      );
    };
    req.onerror = () => fail(req.error);
    req.onblocked = () => {
      blocked = true;
      fail(Error('Close other SketchBoard tabs to unlock local storage.'));
    };
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = () => db.close();
      ok(db);
    };
  });
}
/** Fast startup reads just the active document. Read the pointer and its target under the same lock. */
export function currentRevision(
  db: IDBDatabase,
): Promise<{ head: number; row: Revision | undefined }> {
  return new Promise((ok, fail) => {
    const tx = db.transaction(['meta', 'revisions']),
      req = tx.objectStore('meta').get('head');
    let row: Revision | undefined;
    req.onsuccess = () => {
      if (req.result !== undefined) {
        const doc = tx.objectStore('revisions').get(req.result);
        doc.onsuccess = () => {
          row = doc.result;
        };
      }
    };
    tx.oncomplete = () => ok({ head: req.result ?? 0, row });
    tx.onabort = () => fail(tx.error ?? Error('Current revision read aborted.'));
  });
}
/** Head and revisions come from the same read snapshot, even if a second tab is writing. */
export function archive(db: IDBDatabase): Promise<{ head: number; rows: Revision[] }> {
  return new Promise((ok, fail) => {
    const tx = db.transaction(['meta', 'revisions']);
    const head = tx.objectStore('meta').get('head'),
      rows = tx.objectStore('revisions').getAll();
    tx.oncomplete = () => ok({ head: head.result ?? 0, rows: rows.result });
    tx.onabort = () => fail(tx.error ?? Error('Revision read aborted.'));
  });
}
/** Open readwrite over both stores. Requests run in FIFO order and other writers cannot interleave.
 * Compare the head INSIDE this transaction. A quota failure, request error or abort rolls back all
 * inserts, pruning and the pointer update together. A successful individual put is not a durable save.
 */
export function append(
  db: IDBDatabase,
  expected: number,
  entries: readonly Snapshot[],
  protectFirst = false,
): Promise<number> {
  if (!entries.length) return Promise.reject(Error('Cannot save an empty revision batch.'));
  return new Promise((ok, fail) => {
    const tx = db.transaction(['meta', 'revisions'], 'readwrite', { durability: 'strict' });
    const meta = tx.objectStore('meta'),
      store = tx.objectStore('revisions');
    let conflict = false,
      last = 0,
      protectedId = 0;
    tx.onabort = () =>
      fail(conflict ? new RevisionConflict() : (tx.error ?? Error('Save transaction aborted.')));
    tx.oncomplete = () => ok(last);
    const head = meta.get('head');
    head.onsuccess = () => {
      if ((head.result ?? 0) !== expected) {
        conflict = true;
        tx.abort();
        return;
      }
      // Queue dependent requests synchronously from IDB callbacks to keep the transaction active.
      for (const [i, entry] of entries.entries()) {
        const write = store.add({ ...entry, bucket: entry.name ? 'checkpoint' : 'auto' });
        write.onsuccess = () => {
          last = Number(write.result);
          if (i === 0 && protectFirst) protectedId = last;
          if (i !== entries.length - 1) return;
          meta.put(last, 'head');
          for (const [bucket, limit] of [
            ['auto', automaticLimit],
            ['checkpoint', checkpointLimit],
          ] as const) {
            const keys = store.index('bucket').getAllKeys(bucket);
            keys.onsuccess = () => {
              const expired = keys.result
                .filter((id) => id !== last && id !== protectedId)
                .slice(0, Math.max(0, keys.result.length - limit));
              for (const id of expired) store.delete(id);
            };
          }
        };
      }
    };
  });
}
