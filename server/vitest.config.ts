import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/globalSetup.ts'],
    setupFiles: ['tests/setup.ts'],
    // Integration tests share one in-memory MongoDB per file; run files sequentially for stable timings.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 120000,
  },
});
