# SketchBoard

SketchBoard opens a local whiteboard with a selectable launch strategy map. Choose Rectangle, Ellipse, Diamond, Line, Arrow, or Pencil and drag to draw. For Text, enter a single-line label in Properties and click or drag to place it. Eraser removes ink along its path. Release to commit one edit, or press Escape during the drag to discard it. Undo and redo work for all eight tools.

Properties controls the next mark's stroke color, fill for closed shapes, width and opacity. A pencil tap makes a dot. The application menu can clear the canvas, restore the starter map, or load a three-shape sample. Edits last for the current session.

## Prerequisites

- Node.js 24 or later
- npm 11 or later

## Getting started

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
