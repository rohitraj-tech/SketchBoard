import { defineConfig } from '@playwright/test';

/** Test the served application so layout, focus and lazy-loading use real browser behavior. */
export default defineConfig({
  testDir: './apps/web/tests',
  use: {
    baseURL: 'http://127.0.0.1:4174',
    ...(process.env.SKETCHBOARD_BROWSER ? { channel: process.env.SKETCHBOARD_BROWSER } : {}),
  },
  webServer: [
    {
      command: 'npm run dev -w @sketchboard/web -- --host 127.0.0.1 --port 4174 --strictPort',
      url: 'http://127.0.0.1:4174',
    },
    {
      // Exercise the production service worker separately from Vite's development middleware.
      command:
        'npm run build -w @sketchboard/web && npm exec -w @sketchboard/web -- vite preview --host 127.0.0.1 --port 4175 --strictPort',
      url: 'http://127.0.0.1:4175',
    },
  ],
});
