# Database design

The canonical collection, index, transaction, startup and shutdown description is [DATABASE.md](DATABASE.md). MongoDB must support replica-set transactions. Boards contain their current scene and per-element versions; memberships enforce board access; accepted operations provide sequence and idempotency. Collaboration updates the board and accepted-operation record atomically. The separate `BoardRevision` model is not an automatic per-operation history.

The current design stores the whole scene in a MongoDB document and retains accepted operations indefinitely. Document size, retention, backup, compaction and operational monitoring need explicit production planning. Local SafeCanvas revisions are stored separately in browser IndexedDB.

## Encrypted staging backups

The operator CLI supports small databases with at most 8 MiB of serialized application BSON. It requires Node 24, a server build and a MongoDB deployment supporting transactions. The five durable collections are users, boards, memberships, revisions and accepted operations. Raw BSON preserves dates, object IDs and password hashes. No authentication sessions are included. Browser-only SafeCanvas data requires a separate export.

**Backup.** On a trusted machine, install the locked dependencies and run `npm run build`. Inject `BACKUP_SOURCE_URI` with an explicit database name and a dedicated, randomly generated 32-byte `BACKUP_KEY_HEX` encoded as 64 hex characters through a secret manager. Use a read-only source account with collection listing and transactional read access. The CLI reads the process environment directly. It does not use the app's environment file or JWT key.

```sh
npm run db:backup -- /private/backups/staging-001.sbdb
```

Choose a new filename on each run. Only a successful exit confirms completion. A failed disk write may leave an incomplete file. Keep archives on restricted storage outside Git and the service filesystem. Protect and retain the key separately. Losing it makes recovery impossible. Use an approved scheduler with unique filenames and failure alerts if periodic exports are needed. No scheduler, remote archive destination or retention policy is provisioned.

The exporter uses [snapshot read concern](https://www.mongodb.com/docs/manual/reference/read-concern-snapshot/) and majority write concern in a single transaction. It encrypts the completed snapshot in memory with [AES-256-GCM](https://nodejs.org/docs/latest-v24.x/api/crypto.html), a fresh 12-byte nonce and a 16-byte authentication tag. A version signature is also authenticated. Larger datasets, longer recovery windows and point-in-time recovery require a separately tested database backup service.

**Restore.** Use a trusted archive and the matching key. Set `RESTORE_TARGET_URI` to an isolated empty database named `sketchboard_restore_<unique suffix>`. Give the restore identity access to this target alone. Keep other writers and the application disconnected until validation finishes.

```sh
npm run db:restore -- /private/backups/staging-001.sbdb
```

Authentication and destination checks precede index creation. A failed import can leave empty indexed collections. Retry in a fresh database. All restored records are inserted in one transaction. Indexes come from the current application schemas, so use a compatible release. The reported capture time is the exporter's clock during capture, not a replication timestamp. Verify board contents, user access, sequences, duplicate handling and a new edit before considering any cutover. Never restore in place.
