import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Backend tests run without a browser; browser UI tests can opt into jsdom later.
    environment: 'node',
    include: ['apps/**/*.test.ts'],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});
