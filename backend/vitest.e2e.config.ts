import { defineConfig } from 'vitest/config';

// End-to-end tests against real servers + the real Supabase project (see test/e2e/api.e2e.test.ts).
export default defineConfig({
  test: {
    include: ['test/e2e/**/*.e2e.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
