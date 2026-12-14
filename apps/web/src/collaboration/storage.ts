import type { BoardOperation, BoardSnapshot } from '@sketchboard/shared';
export interface RecoveryState {
  key: string;
  snapshot: BoardSnapshot | null;
  pending: BoardOperation[];
  conflicts: { operation: BoardOperation; reason: string }[];
}
/** Local recovery is scoped by authenticated user and board. Each queue transition commits atomically. */
export function openRecovery(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('SketchBoard-Collaboration', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('boards', { keyPath: 'key' });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}
export function loadRecovery(db: IDBDatabase, key: string): Promise<RecoveryState> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('boards'),
      req = tx.objectStore('boards').get(key);
    tx.oncomplete = () =>
      resolve(req.result ?? { key, snapshot: null, pending: [], conflicts: [] });
    tx.onabort = () => reject(tx.error ?? Error('Recovery read failed.'));
  });
}
export function saveRecovery(db: IDBDatabase, state: RecoveryState): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('boards', 'readwrite', { durability: 'strict' });
    tx.objectStore('boards').put(state);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? Error('Offline queue save failed.'));
  });
}
