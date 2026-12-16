import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Two integration suites boot independent MongoDB replica sets. Avoid overlapping
    // their startup and teardown on memory-constrained workers, including Windows CI.
    fileParallelism: false,
    environment: 'node',
    include: ['apps/**/*.test.ts'],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});
