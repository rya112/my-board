import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
    // Vitest 5's on-disk module cache broke local runs right after editing files ("Cannot read
    // properties of undefined (reading 'config')"). Without it, each run transforms everything
    // again, which takes a few seconds here.
    fsModuleCache: false,
  },
});
