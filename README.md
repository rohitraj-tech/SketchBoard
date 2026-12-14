# SketchBoard

The **Boards** button opens the account dashboard. Registration, sign-in and shared server boards require the backend and MongoDB. Open a server board to collaborate; the local SafeCanvas remains separate. See [real-time collaboration](docs/REALTIME_COLLABORATION.md) and [security documentation](docs/SECURITY.md).

SafeCanvas automatically saves local revisions and supports checkpoints, recovery and portable backups. Browser site data can be cleared or evicted, so keep a separate backup. See [SafeCanvas](docs/SAFECANVAS.md) for recovery and storage details.

SketchBoard opens a local whiteboard with a selectable launch strategy map. Choose Rectangle, Ellipse, Diamond, Line, Arrow, or Pencil and drag to draw. For Text, enter a single-line label in Properties and click or drag to place it. Eraser removes ink along its path. Release to commit one edit, or press Escape during the drag to discard it. Undo and redo work for all eight tools.

Properties controls the next mark's stroke color, fill for closed shapes, width and opacity. A pencil tap makes a dot. The application menu can clear the canvas, restore the starter map, or load a three-shape sample. Edits last for the current session.

## Editing elements

Choose Select and click a drawn element. Shift-click adds or removes elements from the selection. Drag a selected element to move the selection, a corner handle to resize, or the round handle above it to rotate. Escape cancels an active transform. In Properties you can group, ungroup, duplicate, delete, or send the selection to the front or back.

Copy and paste use a clipboard local to the open board. Use Ctrl (Command on macOS) with C, V, D or G for copy, paste, duplicate or group. Add Shift to the group shortcut to ungroup. Delete removes the selection. To bind an arrow, draw its endpoint on a rectangle, ellipse, diamond or text label. The contact point follows later transforms of that target.

## Editor navigation

Drag with Hand (`H`) to pan the board, or use the arrow keys. Scroll over the board to zoom around the cursor. The zoom buttons scale around the viewport center. Press `F` to fit the starter map and drawing, `0` to return home at 100%, and `V` to select again.

In canvas Properties, enable **Snap & align** to snap geometric drawing points to the 18-unit grid. Moving a selection aligns its edges or center to nearby elements. A temporary guide marks the alignment. Pencil and eraser paths remain freehand.

Undo uses Ctrl/Command+Z. Redo uses Ctrl/Command+Shift+Z or Ctrl+Y. Up to 50 document commands are retained. Pan, zoom, fit and snapping preferences preserve both history stacks.

## Prerequisites

- Node.js 24 or later
- npm 11 or later

## Getting started

The backend requires a running MongoDB instance. For local development, set `MONGODB_URI` as shown in `.env.example`, then run `npm run db:index --workspace @sketchboard/server` once before starting the services. See [API](docs/API.md) and [database architecture](docs/DATABASE.md). Do not commit a credential-bearing URI.

1. Copy `.env.example` to `.env` and adjust values when needed.
2. Run `npm install`.
3. Run `npm run dev`.
4. Open the Vite URL shown in the terminal (normally `http://localhost:5173`).
5. Check the API at `http://localhost:3001/health`.

## Workspace layout

- `apps/web` — React, Vite, and Tailwind CSS frontend.
- `apps/server` — Express API with validated environment configuration.
- `packages/shared` — types that can be safely used by both applications.
- `docs` — project decisions, delivery progress, and troubleshooting notes.

## Quality commands

| Command                | Purpose                                           |
| ---------------------- | ------------------------------------------------- |
| `npm run dev`          | Starts the web app and API together.              |
| `npm run build`        | Builds production artifacts.                      |
| `npm run lint`         | Checks code-quality rules.                        |
| `npm run format:check` | Checks formatting with Prettier.                  |
| `npm run typecheck`    | Runs strict TypeScript checks in every workspace. |
| `npm test`             | Runs the Vitest suite.                            |

Browser component and layout tests run with `npm run test:ui` after `npx playwright install chromium`. To use installed Chrome instead, set `SKETCHBOARD_BROWSER=chrome`.

## Environment variables

| Name       | Required | Default       | Description                                           |
| ---------- | -------- | ------------- | ----------------------------------------------------- |
| `NODE_ENV` | No       | `development` | Runtime mode: `development`, `test`, or `production`. |
| `PORT`     | No       | `3001`        | HTTP port for the Express server (1–65535).           |
