# SketchBoard

SketchBoard is a production-oriented, real-time collaborative whiteboard inspired by Excalidraw. This repository currently contains the Part 1 engineering foundation; the drawing editor has not been implemented.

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

## Environment variables

| Name       | Required | Default       | Description                                           |
| ---------- | -------- | ------------- | ----------------------------------------------------- |
| `NODE_ENV` | No       | `development` | Runtime mode: `development`, `test`, or `production`. |
| `PORT`     | No       | `3001`        | HTTP port for the Express server (1–65535).           |
