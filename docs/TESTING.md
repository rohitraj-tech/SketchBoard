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
