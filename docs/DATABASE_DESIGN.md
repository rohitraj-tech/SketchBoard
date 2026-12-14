# Database design

The canonical collection, index, transaction, startup and shutdown description is [DATABASE.md](DATABASE.md). MongoDB must support replica-set transactions. Boards contain their current scene and per-element versions; memberships enforce board access; accepted operations provide sequence and idempotency. Collaboration updates the board and accepted-operation record atomically. The separate `BoardRevision` model is not an automatic per-operation history.

The current design stores the whole scene in a MongoDB document and retains accepted operations indefinitely. Document size, retention, backup, compaction and operational monitoring need explicit production planning. Local SafeCanvas revisions are stored separately in browser IndexedDB.
