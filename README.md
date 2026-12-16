# SketchBoard

SketchBoard is a local-first whiteboard with a native Canvas 2D drawing engine and server-authoritative collaborative editing. It addresses a practical problem: sketches should remain usable when a network drops, while shared edits should make conflicts visible instead of silently overwriting work.

![SketchBoard editor displaying the built-in shape sample](docs/assets/sketchboard-editor.png)

![SketchBoard editor in dark theme](docs/assets/sketchboard-dark.png)

The screenshot is captured from the running application in an isolated browser profile; see [testing](docs/TESTING.md) to reproduce it.

## Highlights

- **SafeCanvas:** IndexedDB autosave, checkpoints, revision recovery, and portable JSON, SVG and PNG exports. Browser storage can be cleared or evicted: keep a separate backup.
- **Diagram Doctor:** deterministic, reviewable diagnostics and bounded obstacle-aware routing. Suggestions change a diagram only when applied.
- **ScaleCanvas:** spatial culling, dirty-frame scheduling, adaptive interaction quality and debug metrics.
- **Collaboration:** authenticated board rooms, server-ordered element operations, offline queues and preserved conflicts. This is optimistic version checking, not a CRDT.
- **Drawing and navigation:** shapes, freehand, text, arrows, selection, transforms, bounded undo/redo, pan, zoom, grid and snapping.

## Architecture

```mermaid
flowchart LR
  Browser[React editor] --> Engine[Canvas 2D engine]
  Browser --> Local[(IndexedDB: SafeCanvas and queue)]
  Browser -->|HTTPS and WebSocket, same origin| Server[Express and Socket.IO]
  Server -->|transactions| Mongo[(MongoDB replica set)]
```

The npm workspaces are `apps/web` (React, TypeScript, Vite, Tailwind CSS), `apps/server` (Node.js, Express, Mongoose, Socket.IO) and `packages/shared` (typed contracts). The browser uses native IndexedDB and Canvas APIs. See [architecture](docs/ARCHITECTURE.md) and [drawing engine](docs/DRAWING_ENGINE.md).

## Getting started

Prerequisites: Node.js 24+, npm 11+, and a MongoDB replica set for accounts and shared boards. A standalone MongoDB server cannot run the required multi-document transactions. Local SafeCanvas remains separate from shared boards.

```sh
npm ci
cp .env.example .env
npm run db:index --workspace @sketchboard/server
npm run dev
```

On Windows PowerShell use `Copy-Item .env.example .env`. Start a local replica set and edit `.env` first; never commit credentials. Open the Vite URL, normally `http://localhost:5173`. The API liveness endpoint is `http://localhost:3001/health`; `/ready` checks the database connection.

## Environment

| Variable           | Development default     | Production                                                               |
| ------------------ | ----------------------- | ------------------------------------------------------------------------ |
| `NODE_ENV`         | `development`           | Set `production`.                                                        |
| `PORT`             | `3001`                  | HTTP listener port supplied by the host.                                 |
| `BIND_HOST`        | `127.0.0.1` in example  | Use `0.0.0.0` for container ingress (default when unset).                |
| `MONGODB_URI`      | local MongoDB           | Required private replica-set connection URI.                             |
| `JWT_SECRET`       | random per process      | Required private random secret, at least 32 characters.                  |
| `FRONTEND_ORIGIN`  | `http://localhost:5173` | Exact public HTTPS origin, without a trailing slash.                     |
| `TRUST_PROXY_HOPS` | `0`                     | Set only after verifying the trusted proxy topology and header handling. |

Build with `npm run build`, create database indexes with `node apps/server/dist/config/createIndexes.js`, then run `npm start`. The production server serves the built frontend, API and WebSocket on one origin. Full hosting instructions and limitations are in [deployment](docs/DEPLOYMENT.md).

## Quality checks

The [staging guide](docs/DEPLOYMENT.md#optional-render-staging-blueprint) covers the optional Render Blueprint and opt-in health monitor. For small staging databases, follow the [encrypted backup and restore procedure](docs/DATABASE_DESIGN.md#encrypted-staging-backups). No hosted service or backup schedule is created by cloning this repository.

Run `npm run verify:staging` to build the application, smoke-test the compiled server and run a [sustained collaboration check](docs/TESTING.md#sustained-collaboration) on loopback. It creates disposable databases and never targets hosted users.

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:ui
```

The Vitest/Supertest integration tests use an isolated MongoDB replica set and may download a MongoDB binary. The Playwright suite starts local development and production-preview servers. See [TESTING.md](docs/TESTING.md) for prerequisites and screenshot capture.

## Measured performance

In two [local collaboration bursts](docs/TESTING.md#collaboration-load-test), 110 authenticated Socket.IO clients on one board each received all 110 committed operation IDs and 109 peer cursors. Edit acknowledgement p95 was 2.76 s and 6.31 s. This measures a short, simultaneous burst on one machine. Sustained capacity on production infrastructure remains unverified.

In a paired synthetic Chrome run on an AMD Ryzen 7 4800H, warm CPU submission p95 for 500 / 2,000 / 5,000 distributed rectangles was **0.2 / 0.2 / 0.2 ms** with culling versus **1.0 / 3.6 / 9.7 ms** without; 55 rectangles were painted in each fixture. These are not end-to-end or GPU measurements. Cold builds and real-world interactions can be slower; methodology and limitations are in [PERFORMANCE.md](docs/PERFORMANCE.md).

## Security and limitations

Passwords use salted scrypt; short-lived access tokens and rotating refresh tokens use HTTP-only, SameSite=Strict cookies, with Secure enabled in production. Exact-origin checks protect state-changing requests. The server checks board membership and element versions before committing operations in MongoDB transactions. Read the deployment and [security](docs/SECURITY.md) guides before exposing the service.

The server currently requires a single Socket.IO instance; rate limiting is per process, accepted operations grow without compaction, collaborative multi-element gestures are not atomic, and same-element conflicts require manual review. Diagram Doctor's accuracy has only been measured on a small synthetic set. Browser site data clearing can remove local revisions and pending edits. Independent security review, production backups, monitoring and recovery exercises remain necessary.

## Roadmap

Potential future work includes stronger multi-instance coordination and rate limiting, operation retention and compaction, independently evaluated diagnostics, account recovery, and broader device/browser performance validation. These are not implemented promises.

## Documentation

Start with [System design](docs/SYSTEM_DESIGN.md) for the edit lifecycle, failure handling and scaling constraints.

[Architecture](docs/ARCHITECTURE.md) · [Drawing engine](docs/DRAWING_ENGINE.md) · [Collaboration](docs/REALTIME_COLLABORATION.md) · [API](docs/API.md) · [Database](docs/DATABASE_DESIGN.md) · [SafeCanvas](docs/SAFECANVAS.md) · [Diagram Doctor](docs/DIAGRAM_DOCTOR.md) · [Performance](docs/PERFORMANCE.md) · [Security](docs/SECURITY.md) · [Testing](docs/TESTING.md) · [Deployment](docs/DEPLOYMENT.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Decisions](docs/DECISIONS.md) · [Progress](docs/PROGRESS.md)
