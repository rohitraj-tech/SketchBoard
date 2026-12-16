# Real-time collaboration

Open a server board from the account dashboard. A viewer can inspect the board. Owners and editors can draw and transform elements. The separate local SafeCanvas remains available from the local editor. Collaboration uses a board-scoped local recovery database for the last snapshot, queued operations and rejected edits.

```mermaid
sequenceDiagram
    participant A as Editor
    participant S as Socket.IO server
    participant D as MongoDB
    participant B as Other participant
    A->>S: board:join (board ID)
    S->>D: Check session and membership, read board
    D-->>S: Scene, sequence and element versions
    S-->>A: board:snapshot
    A->>A: Persist pending element operation locally
    A->>S: board:operation (ID, expected version, payload)
    S->>D: Transaction: authorize, compare version, update scene and revision, insert operation
    D-->>S: Commit
    S-->>A: board:ack
    S-->>B: board:operation
```

Each element has an independent version. Every mutation has a unique operation ID and expected element version. The server assigns a board-wide sequence inside the MongoDB transaction. A repeated ID with the same actor and payload returns its original acknowledgement and rebroadcasts the committed operation to repair a potentially lost broadcast; clients discard sequences they have already applied. A reused ID with different data is rejected. Membership and session are checked when joining and again for each mutation. Operation and cursor broadcasts are sent only to participants whose membership and session are still valid.

```mermaid
sequenceDiagram
    participant A as Reconnecting editor
    participant L as IndexedDB recovery queue
    participant S as Server
    A->>L: Load cached snapshot and pending operations
    A->>S: board:join / board:resync
    S-->>A: Authoritative board:snapshot
    loop Pending operations in order
      A->>S: board:operation with original ID and version
      alt Already committed or accepted
        S-->>A: board:ack
        A->>L: Remove acknowledged operation
      else Element version changed
        S-->>A: board:conflict
        A->>L: Preserve rejected operation for review
        A->>S: board:resync
      end
    end
```

The recovery queue is partitioned by user and board. Reloading after a disconnection retains pending and rejected operations, provided browser site data is retained. The editor displays rejected operation JSON and lets the user dismiss it after review. A collaborative undo submits a new version-checked operation. It can itself conflict if someone changed that element.

Cursors are ephemeral world coordinates, throttled on both client and server. They are not persisted. The editor sends completed element changes rather than pointer-move traffic. Client disconnect and unmount remove event listeners; the server removes socket presence on disconnect. Socket sessions use the existing HTTP-only access cookie, and the client attempts refresh on an expired session.

## Limitations and operations

The client remembers the highest observed sequence while the initial snapshot or a resync is pending. An older snapshot triggers a fresh request before the client replays its offline queue. This also handles duplicate notifications that arrive before the first snapshot without buffering their payloads.

Each server process orders writes and fan-out per board. Failure of one operation leaves the next eligible to run. The server checks live sessions and board memberships with two batched queries per delivery, retaining no authorization cache between deliveries. Cursor updates share a 50 ms room interval and retain the most recent coordinate per socket. Disconnecting removes the socket identity. The next join rebuilds presence from authorized connections.

This is optimistic per-element version checking, not a CRDT. Simultaneous edits to different elements can both succeed. Concurrent edits to the same element do not merge; the rejected payload is retained locally for manual review. A multi-element gesture produces separate operations and is not atomic as a group. Collaborative undo is per acknowledged element in the current editor session. Reordering, grouping and background settings are not synchronized by the shared editor. Arrow bindings and multi-element changes can therefore temporarily pass through intermediate states.

The current server uses an in-process Socket.IO room registry and must run as a single instance. MongoDB must be a replica set with the indexes from `npm run db:index --workspace @sketchboard/server`. Operations remain stored for idempotency and replay, so production needs a retention/compaction policy that preserves duplicate detection. The entire scene is read when joining or resynchronizing; large boards are constrained by MongoDB's document limit. A board's element-version history is limited to 25,000 distinct IDs.

For deployment, forward WebSocket upgrades on `/socket.io` to the application and configure the exact `FRONTEND_ORIGIN`, HTTPS, cookies, MongoDB and JWT secret as described in [SECURITY.md](SECURITY.md). The transport requires WebSocket support.

## Debugging

- If a connection stays offline, inspect the browser network panel for WebSocket upgrades, cookie delivery, the configured origin, and the server's structured logs. Do not paste cookies or tokens into logs.
- If joining fails, verify the user is signed in and has a current membership. Reload after a changed or expired session.
- If pending edits do not drain, check MongoDB readiness, the replica-set transaction configuration and indexes. A rejected operation remains in the conflict panel.
- If collaborators disagree, reconnect to obtain a fresh snapshot. Compare board revision sequences and operation IDs in server-side records; do not edit the stored scene manually during active sessions.
- Browser site-data clearing can remove the offline queue. Export or copy a rejected edit before dismissing it.
