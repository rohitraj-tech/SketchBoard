# Architecture

SketchBoard is an npm-workspace monorepo. `apps/web` contains the React editor, native Canvas engine, IndexedDB persistence, diagnostics and Socket.IO client. `apps/server` contains the Express API, authentication, MongoDB models and collaboration service. `packages/shared` holds shared TypeScript contracts. A production Express process serves the frontend build, REST endpoints and WebSocket upgrades at one origin.

```mermaid
flowchart TB
  UI[React editor and dashboard] --> Engine[Canvas input, scene and renderer]
  UI --> Safe[SafeCanvas IndexedDB]
  UI --> Sync[Socket.IO client and recovery queue]
  Sync --> Server[Express and Socket.IO]
  Server --> DB[(MongoDB replica set)]
  Doctor[Diagram Doctor] --> Engine
```

The local board and server boards are separate. The local document uses bounded command history and durable IndexedDB revisions. Shared boards use per-element versioned operations and an authoritative server sequence. Scene records, not bitmap pixels, are persisted. See [drawing](DRAWING_ENGINE.md), [collaboration](REALTIME_COLLABORATION.md), [database](DATABASE_DESIGN.md), and [deployment](DEPLOYMENT.md).
