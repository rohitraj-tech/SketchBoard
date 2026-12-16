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
