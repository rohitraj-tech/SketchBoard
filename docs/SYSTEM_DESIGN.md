# SketchBoard system design

## Where the data lives

| Data                              | Authority                       | Recovery boundary                                                                                            |
| --------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Local board and revisions         | SafeCanvas in browser IndexedDB | Export a portable backup before clearing site data. Server backups cannot recover local boards.              |
| Shared scene and element versions | MongoDB board document          | The board revision advances atomically with the accepted operation record.                                   |
| Pending shared edits              | IndexedDB per account and board | Reconnect, obtain a fresh snapshot, then retry the original IDs. Rejected edits remain available for review. |
| Cursors and presence              | One Socket.IO process           | Ephemeral. Clients rejoin after a restart.                                                                   |

## Request and edit flow

```mermaid
flowchart LR
  Web[Browser] -->|HTTPS| Edge[TLS proxy]
  Edge -->|REST and static files| App[One Express process]
  Edge -->|WebSocket upgrade| Rooms[Socket.IO rooms in same process]
  Web -->|Local revisions and pending edits| IDB[(IndexedDB)]
  App --> DB[(MongoDB replica set)]
  Rooms -->|Ordered writes per board| Tx[Membership and version checks]
  Tx -->|Atomic commit| DB
  DB -->|Commit result| Rooms
  Rooms -->|ACK and authorized fan-out| Web
```

1. Express serves the application and authenticates API requests. A WebSocket handshake verifies the browser origin, signed access cookie and server session.
2. A join checks membership and subscribes before loading the scene. A client that already observed a higher sequence asks for a newer snapshot before replaying offline edits.
3. On gesture completion, the client persists the intended edit locally and submits one operation per changed element. The server orders work for each board and rechecks the sender after the wait.
4. The transaction checks the role, handles duplicate IDs, checks the expected element version, then records the new scene, versions, revision and operation. An aborted transaction produces no committed broadcast.
5. The server acknowledges the author and checks recipient sessions and memberships in batches before delivery. Clients request a snapshot on a sequence gap. A conflicting change stays local for review.

## Capacity and failures

One process owns presence, per-board ordering and cursor scheduling. Different boards can advance independently. Each board has one serialized write path, and modifying a large scene increases transaction work. Each broadcast still needs one message per peer. If every participant moves a cursor, fan-out can grow quadratically even with throttling. The [local burst measurement](TESTING.md#collaboration-load-test) cannot predict sustained capacity.

A failed recipient lookup disconnects affected sockets so they can resynchronize. A process failure after commit can interrupt delivery. Replaying an acknowledged operation ID is safe only while its deduplication record remains available. The server has no durable broadcast outbox. A missed final edit may require a reconnect if no later sequence exposes a gap.

Before serving real users, verify the replica set, indexes, TLS proxy, independent backups and operational alerts. Keep one instance until cross-instance ordering and fan-out have been designed and tested. Follow the [deployment runbook](DEPLOYMENT.md) and [collaboration protocol](REALTIME_COLLABORATION.md).
