# Engineering Decisions

## Part 10

Shared boards use individual versioned element operations, server sequencing and a board/user-scoped IndexedDB queue. MongoDB transactions commit the scene, sequence and accepted operation together. Room access is rechecked for every mutation. Rejected changes remain on the client rather than replacing the authoritative element. This is an optimistic conflict-detection model, not a CRDT.

## Part 9

Authentication uses scrypt password hashes and short-lived access JWTs bound to revocable database sessions. A hashed single-use refresh token rotates atomically. Exact Origin checks and JSON-only mutation requests protect cookie-authenticated routes against cross-site form submissions. Server board records and the pre-existing local SafeCanvas remain separate until a sync protocol is implemented.

## Part 8

The Express process connects to MongoDB before listening, with index creation as an explicit deployment step. Operational probes are public; board access is deliberately not routed until an authenticated identity and authorization layer exist. The membership repository performs bounded keyset pagination and returns projected metadata. A replica-set test verifies transaction rollback and uniqueness constraints.

## Part 7

SafeCanvas retains versioned board snapshots in IndexedDB, with the head pointer and revision changes in one strict-durability transaction. Optimistic autosaves are serialized and compare the durable head within the write transaction to reject stale tabs. Destructive operations wait for a checkpoint and replacement to commit before changing the editor. The production service worker precaches release assets so an installed shell can reopen offline.

## Part 6

Completed document edits produce a forward command and its inverse. Each stores the changed fields, element records, removed IDs and, when necessary, layer order. History shares immutable geometry with the scene. Its limit is 50 commands across undo and redo; memory per command depends on the size of the edit.

Camera translation uses CSS pixels relative to the viewport center. Canvas input, the starter map and the repeating grid share this reference. Snap candidates for a selection move are measured at pointer down. During the drag, a six-screen-pixel tolerance keeps alignment consistent across zoom levels.

## Part 5

Each canvas element can carry a six-number affine matrix. Edits compose a world-space transform with the saved matrix, preserving original path samples and text geometry across previews and undo. Selection uses reverse paint order, a world-space bounding-box filter and a shape-specific test. Group members share an ID while retaining their individual layer positions.

Arrow contacts store a target ID and target-local point. After edits, a single indexed pass resolves the contacts to world coordinates. Deletion detaches the affected endpoint at its last position. A duplicate or pasted group remaps internal references and detaches external ones. Eraser strokes remain compositing masks.

## Part 4

All tools share the captured-pointer lifecycle. Each drag snapshots its style at pointer down. Pencil and eraser keep ordered world-space samples, including coalesced pen events, in the active draft. Only pointer up can append a scene record. Escape, pointer cancellation and lost capture discard the draft.

Eraser records a stroke mask at its position in scene order. Replaying the mask removes earlier canvas ink wherever the path passes, preserves later marks and lets undo restore the original drawing. The starter map remains a separate HTML layer. Text placement uses a single-line Properties input so the same capture and cancellation rules apply to labels.

## Part 3

The drawing engine lives in `apps/web/src/engine`. Versioned scene snapshots store ordered shape records with stable IDs and world-space endpoints. Undo reuses snapshots, while pointer movement updates a private draft and requests one animation frame. The renderer replays the committed records followed by the draft. The React adapter supplies snapshots, zoom and theme, and disposes the native engine when the canvas unmounts.

The starter strategy map remains an accessible HTML layer. The native drawing surface intercepts pointer input only while a shape tool is active. Drawn shapes support creation and document history in this release.

## Part 2

The starter diagram uses semantic buttons so pointer and keyboard users can inspect the same nodes. Document edits use bounded snapshot history. Theme, zoom and selection belong to the view and stay outside undo history. The local session indicator describes the board's actual connection mode.

## Part 1

### npm workspaces

The project uses npm workspaces to keep the web application, API, and shared contracts versioned together without adding a separate monorepo orchestrator. This is sufficient for the current three-package scope and avoids an unnecessary dependency.

### Runtime boundary

The Express application is created separately from the network listener. This lets tests verify HTTP behavior without binding a real port, and leaves a clean boundary for future Socket.IO initialization.

### Environment validation

The server validates `NODE_ENV` and `PORT` using Zod during startup. Invalid configuration fails fast with a typed error before traffic is accepted.

### Deferred integrations

MongoDB, Socket.IO, and IndexedDB are intentionally not installed in Part 1. Their addition before persistence and real-time features exist would increase dependency and security surface without providing behavior.

# Part 11 — Diagram Doctor

Use opt-in semantic rules and conservative geometry heuristics because diagrams do not encode user intent. An inspection is read-only; a correction must be explicitly applied against its original snapshot. Preserve obstacle-aware routes as local arrow waypoints so canvas, export and collaboration share the same serializable representation. Search is bounded and may decline to suggest a route. Multi-element collaborative corrections retain the existing per-element operation semantics.

# Part 12 — ScaleCanvas

Keep Canvas 2D and its existing dirty-frame scheduler. Index immutable snapshots and restore z-order after querying; always draw text to avoid relying on unstable font bounds. Reduce backing resolution only during large active gestures and restore full fidelity when idle. Keep the export path separate. Avoid worker complexity until profiling demonstrates a need; cache bounds with weak keys and accept that changing preview snapshots rebuilds the index.

# Part 13 — Engineering audit

Reuse the existing bounded spatial-hash fallback for unsafe integer coordinates, share corrected stroke bounds with the renderer, and convert arrow gestures and bindings between world and arrow-local coordinates. Remove departed cursor state on presence changes. Upgrade Zod in both workspaces to address the reported dependency advisory, retaining the existing payload limits and validation checks.

# Part 14 — Release preparation

Serve the production frontend, API and Socket.IO from one Express origin to match strict cookies and the existing client URLs. Keep proxy trust explicit and disabled by default. A single server instance is required by the current room registry. Document low-cost hosting as an option with verified limits, not as a deployed or production-ready service.

## Test runner reliability

Use Vitest 4.1.12 with the existing Vite 6 toolchain. Serialize test files so the two disposable MongoDB replica sets do not start concurrently. This trades test throughput for lower peak resource use. The database tests still run competing writes inside a single test.

## Shared-board recovery and contention

Track the highest observed operation sequence while joining. This bounds pre-snapshot memory and avoids exposing an outdated snapshot. A busy board can require another snapshot round trip.

The single server waits for each board write and its broadcast before starting the next write on that board. This reduces contention on the shared revision counter and keeps delivery ordered. Recipient checks use two indexed queries per batch without a cross-event permission cache. A room retains only the latest cursor per socket during each 50 ms interval. These are single-instance decisions. MongoDB transactions remain the source of truth.

## Local staging and sustained load

Smoke and sustained checks share one release launcher. Each invocation creates a new replica set, generates a signing key, runs the compiled index migration and starts the production entry point in a separate process on loopback. Load generation uses distinct pre-seeded sessions so it measures the authenticated collaboration path without relaxing HTTP rate limits. Deployment credentials and an external target are deliberately absent.

The sustained profile schedules writes against a monotonic clock and reports the worst scheduling delay. A sender that waited for acknowledgements would silently reduce offered traffic when the server slowed down. The simultaneous burst remains a separate scenario. Manual CI runs include the longer profile.

## Cloud staging and recovery

Use an optional single-process Render Blueprint with manual deployments. Keep external probes opt-in to avoid unexpectedly waking a sleeping service. The database readiness endpoint uses a bounded live ping shared by concurrent requests, while liveness stays independent of database health.

For small staging datasets, use a separate operator process with an explicit source or restore URI and a dedicated archive key. A single snapshot prevents a mixture of board and operation versions. Exclude sessions, refuse nonempty restore targets and require a new database name. Keep the 8 MiB limit explicit so an in-memory utility cannot be mistaken for a general production backup system.
