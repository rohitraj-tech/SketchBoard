# Troubleshooting

## Intermittent local browser-suite failures during release verification

One two-worker Playwright run encountered a MongoDB `fassert()` startup failure and an unexpectedly exited browser worker. A subsequent one-worker run reached collaboration but received HTTP 500 during outsider registration; that collaboration test passed when retried independently. The exact cause of the 500 was not established from the sanitized logs. Run the suite with `--workers=1`, check available system resources and MongoDB startup logs, and investigate recurring failures without logging cookies, credentials or database URIs. A later full-suite result is recorded in [PROGRESS.md](PROGRESS.md).

## Drawing or inspection stalls on extreme transformed geometry

Large but valid coordinates can transform outside JavaScript's safe integer range. Previously, spatial-hash cell iteration could stop making progress and freeze the tab. The hash now uses its bounded scan fallback for unsafe cell indices. The spatial regression test covers both insertion and query; unusually large documents may still be expensive to inspect.

## Imported strokes or transformed arrows behave unexpectedly

Imported stroke samples need not repeat the initial move point. Picking now includes that first segment. Arrow endpoints and routed waypoints use arrow-local coordinates even when an imported arrow has a matrix; world gestures and bindings are converted accordingly. Selection geometry tests cover both cases.

## Offline app opened without its workspace

The cached Vite asset response varied on the Origin header, so a module request could miss the installed cache while offline. The service worker now matches the explicitly precached same-origin release assets with `ignoreVary`; the production offline-reload browser test exercises this path.

## PNG export failed to decode the starter map

The SVG representation included an unescaped ampersand from the starter map's label. Escaping all starter-map text produces valid XML. The offline export browser test checks that PNG and SVG downloads complete.

## Shared board connection rejected during local development

Some same-origin polling requests omitted the Origin header required by the socket handshake policy. Collaboration now uses WebSocket transport, where the browser sends the Origin header, and checks it against the configured frontend origin. The two-browser collaboration test exercises the Vite WebSocket proxy.

## A newly joined board is missing the latest edit

A committed event can arrive after subscription but before an older snapshot. Previously the client discarded the event if no baseline existed. It now remembers the highest sequence seen and requests another snapshot if necessary. The regression in `apps/web/src/collaboration/connection.test.ts` drives both message orders without relying on network timing. Repeated resynchronization warrants checking snapshot age and the database connection.

## Production startup logs TransactionTopologyError

The database accepted a connection but did not report a transaction-capable topology. Configure a replica set or a compatible sharded deployment, verify its primary and indexes, then retry. The process refuses production traffic before opening its HTTP port. Development still allows a standalone connection, but board transactions require a replica set.

## Slow acknowledgements when many editors join one room

The original server checked each recipient sequentially and launched competing transactions on the same board. The current server batches recipient checks, coalesces cursors and orders writes per board. Use `npm run test:load` to reproduce the local burst. If delivery checks fail, inspect `broadcast_authorization_failed` and database health. Never log raw cookies or document contents.

## Pasted selection disappears after deletion

The SafeCanvas checkpoint can still be pending when a keyboard paste reaches the window listener. The previous implementation selected copies even when the locked session ignored the edit. When the deletion completed, synchronization removed those nonexistent IDs. The local editor now intercepts the shortcut during the lock and applies one deferred paste after the canvas receives the committed deletion. An aborted deletion never triggers a paste. The selection regression holds a competing IndexedDB transaction open to reproduce the ordering.

## Staging probe fails

A live process can return 503 from `/ready` if a bounded database ping fails. Check `database_probe_failed`, database reachability and connection limits. A proxy startup page or redirect also fails the JSON probe. Allow the built-in cold-start retry to finish, then verify the configured Render hostname and service logs.

## Restore refuses an archive

Check the key version in the secret manager and verify that the export job finished. A truncated or modified file cannot authenticate. Confirm the restore database is empty and uses the required prefix. If a failed attempt created indexes, use a fresh target. Never clear an existing database to bypass the guard.
