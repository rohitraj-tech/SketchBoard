# Testing

Install Node.js 24+, npm 11+ and dependencies with `npm ci`. Run:

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
node scripts/verify-production.mjs
npx playwright install chromium
npm run test:ui
```

Vitest includes geometry, history, diagnostics, validation and Supertest/MongoDB integration tests. `mongodb-memory-server` starts an isolated replica set; its first run may need network access to download a compatible MongoDB binary. Playwright starts Vite development and production-preview servers and covers drawing, selection, recovery, dashboard, two-browser collaboration, responsive layouts and rendering comparisons. Ports 3001, 4174 and 4175 must be available. To use installed Chrome, set `SKETCHBOARD_BROWSER=chrome` in the shell. CI executes these checks on Node 24.

To regenerate the README screenshots, start `npm run dev -w @sketchboard/web -- --host 127.0.0.1 --port 4174`, then run `node scripts/capture-screenshots.mjs` with Playwright Chromium installed, or set `SKETCHBOARD_BROWSER=chrome`. The script creates an isolated browser context and captures the application's built-in sample in light and dark themes under `docs/assets`.

The suite is not a substitute for independent security review, production load testing, accessibility testing with assistive technology, or testing on additional browser engines. No aggregate coverage percentage is claimed.

## Collaboration load test

Run `npm run test:load` from the workspace root with Node 24. The harness binds a loopback port and starts a disposable single-node MongoDB replica set. It directly seeds 110 distinct users, memberships and sessions. No deployed URL or configured database is used. All 110 Socket.IO clients join one empty board, wait for full presence, then each sends one cursor update and one distinct rectangle in a simultaneous burst.

The test checks that each observer receives all 110 sequence-to-operation ID pairs and 109 cursor identities, and compares the durable scene with ordered accepted operations. Join latency runs from connection initiation to the initial snapshot. Acknowledgement latency runs from emit to receipt by the sender. Percentiles use the nearest rank across the 110 samples in each run. Completion includes waiting for all observers, sampled at 20 ms intervals.

| Local Windows run                                           | Join p95 | Acknowledgement p95 | Burst completion |
| ----------------------------------------------------------- | -------: | ------------------: | ---------------: |
| Original server                                             | 2,108 ms |           47,249 ms |        51,311 ms |
| Batched checks, ordered writes and cursor coalescing, run 1 | 1,210 ms |            2,756 ms |         2,915 ms |
| Same implementation, run 2                                  | 1,176 ms |            6,312 ms |         6,545 ms |

These are individual observations on Node 24.13.1. The original run overlapped a typecheck. The machine was shared, background activity varied, and these timings do not establish a controlled speedup. The generator and server run in one process. The test excludes HTTP login, network distance, browsers, IndexedDB, TLS and sustained traffic. A 110-user production capacity guarantee would require a separate staging test under a representative workload and agreed latency targets.

## Sustained collaboration

Use `npm run verify:staging` for a fresh build, production smoke test and sustained load. After a successful build, `npm run test:sustained` repeats only the workload. The manual Continuous Integration workflow runs it after the smoke test. Normal pushes still run the shorter checks.

The compiled server runs in a separate process on the same machine as the generator. Each of 110 authenticated clients inserts one rectangle on a shared board and moves it nine times. One edit and one cursor update are scheduled every 100 ms across the whole room. Each client therefore edits every 11 seconds. Absolute send deadlines keep the target rate independent of acknowledgement speed. A delayed sender can catch up with a short burst. The report includes the largest delay and the largest count of unacknowledged operations.

For each edit the harness measures time from actual send to author acknowledgement and time until the last of the 110 clients observes it. Timings use the nearest-rank 95th percentile across 1,100 edits. They exclude rendering and browser storage. Each receiver checks contiguous sequences and operation IDs against persisted history. The test checks the final revision, payloads, element versions and scene order, fails on conflicts or disconnects and probes readiness after each round.

The client cookies use disposable pre-seeded accounts. Only the smoke test uses HTTP registration. These checks do not measure TLS, external network latency, hosted database limits, concurrent logins, sustained pointer movement or 110 active browsers. The burst scenario above remains useful for simultaneous edits.

### Local staging observations

| Windows, Node 24.13.1            | Join p95 |  ACK p95 | All clients p95 | Peak pending | Max scheduling delay | Completion |
| -------------------------------- | -------: | -------: | --------------: | -----------: | -------------------: | ---------: |
| First sustained run              | 1,215 ms | 1,297 ms |        1,332 ms |           16 |               160 ms |  110.801 s |
| Fresh build via `verify:staging` |   804 ms |    38 ms |           57 ms |            1 |                16 ms |  109.967 s |

Both runs passed all ten readiness probes. Each run verified 121,000 client observations of the 1,100 edits, recorded 119,900 peer cursor deliveries and matched the final scene with the ordered operation history. The second run followed a harness refactor and used the release migration alone for indexes. The server code and target rate were the same. The machine was shared and the cause of latency variation was not isolated. Neither result predicts hosted latency.

## Operational checks

With live MongoDB pings enabled, a subsequent Windows run of `npm run test:sustained` passed all ten readiness checks. Each of the 110 clients verified all 1,100 edits. Join p95 was 829 ms, acknowledgement p95 was 37 ms and delivery to all clients took 55 ms at p95. The loopback workload completed in 110.007 s with one pending edit at peak and a maximum scheduling delay of 16 ms.

Run `npm test -- apps/server/test/archive.test.ts apps/server/test/monitor.test.ts apps/server/test/database.test.ts` to verify the archive CLI and readiness failures. The isolated restore drill uses two accounts, one board, one revision and one accepted edit. It checks that incorrect keys and corrupted archives leave the target empty, refuses existing destinations, restores passwords and indexes, rejects a viewer write and deduplicates the original edit before accepting a new owner commit. Sessions must not survive the restore. One Windows run measured 1,522 ms for the restore command including CLI startup. This small fixture cannot establish a recovery objective for a hosted database.

The production smoke test also probes the compiled service over loopback. Hosted probes require a configured staging origin. The GitHub monitor does not receive the database URI or backup key.
