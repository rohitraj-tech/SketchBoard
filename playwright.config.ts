import { defineConfig } from '@playwright/test';

/** Test the served application so layout, focus and lazy-loading use real browser behavior. */
export default defineConfig({
  testDir: './apps/web/tests',
  use: {
    baseURL: 'http://127.0.0.1:4174',
    ...(process.env.SKETCHBOARD_BROWSER ? { channel: process.env.SKETCHBOARD_BROWSER } : {}),
  },
  webServer: {
    command: 'npm run dev -w @sketchboard/web -- --host 127.0.0.1 --port 4174 --strictPort',
    url: 'http://127.0.0.1:4174',
  },
});
