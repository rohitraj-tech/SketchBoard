# SafeCanvas

SafeCanvas saves the current board and its local revision history in the browser's IndexedDB. Open the Saved / Saving / Save failed indicator to create named checkpoints, preview revisions, restore, import, or export. The editor stays on the current board while a preview is displayed. Restore writes a new revision and saves a checkpoint of the previous board in the same transaction.

## Durability and recovery

The revision record, current revision pointer and retention deletions are committed in a single IndexedDB transaction. The indicator changes to Saved only after transaction completion. A failed ordinary save leaves the edit in memory and offers retry and JSON export. A failed destructive edit leaves the old board active. Before clear, replacement, restore, import, removal or an eraser stroke, SafeCanvas stores a checkpoint of the previous board in the same transaction as the change.

If another tab has changed the revision pointer, the stale tab's transaction aborts. Export its unsaved JSON before reloading. On startup, if the current revision is missing or invalid, SafeCanvas searches older records and appends a recovered revision. If none is readable, the editor reports an error and leaves the database intact.

SafeCanvas keeps at most 50 automatic revisions and 15 named checkpoints. The newest revision and the checkpoint immediately preceding a destructive operation are protected during pruning. Undo history remains session-only. Browser quota and available disk space can limit storage before these counts are reached. The app warns when the browser reports at least 80% usage and reports quota failures with a retry option.

Local storage cannot guarantee recovery after browser site data is cleared, the browser profile is lost, or storage is evicted. Download a portable backup and keep it separately. The installed production app shell can reopen offline after its initial successful load and service worker installation. IndexedDB stores edits without a network connection.

## Import and export

JSON export contains the current board. Portable backup contains the retained readable revisions in chronological order, with checkpoint names and timestamps. Import validates the complete versioned file, geometry, IDs and arrow references before making any change. The maximum accepted file is 32 MiB. Import appends the backup's revisions after a safety checkpoint; normal retention limits apply. If an archive would exceed the limit, export the current board as JSON.

PNG and SVG export the complete drawing in world coordinates with the board background, grid and a representation of the starter map. They omit selection handles and the current viewport. PNG dimensions are capped at 4096 pixels on the longest side. SVG uses masks to preserve the order of eraser strokes. Image export represents the starter map using its content and layout, rather than a screenshot of its interactive HTML controls.

## Verification and measured targets

Local Chrome on this development machine ran 30 distinct recovery scenarios, including aborted transactions, stale-tab conflicts, corrupt pointers, quota faults, offline storage, retention, and invalid imports. All 30 passed. Twenty distinct valid JSON/portable-backup round-trip fixtures passed. The full browser suite also checked production offline reopening and all four downloads.

In the local Chrome run, 30 sequential 500-simple-element samples measured p95 autosave at **19 ms** and p95 restore at **46.8 ms**. Autosave is measured from dispatch to the IndexedDB transaction's Saved notification. Restore includes reading revision history and committing the restored revision with its safety checkpoint. These are local observations, not guarantees for other devices, storage pressure, or browser implementations. Other browser and hardware percentiles are TBD.
