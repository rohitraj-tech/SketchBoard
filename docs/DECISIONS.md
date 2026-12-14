# Engineering Decisions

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
