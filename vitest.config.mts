import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
      // Needs `npm run backend:start`. Rooms are independent, so files run in parallel.
      { test: { name: 'backend', globalSetup: ['tests/backend/setup.ts'], include: ['tests/backend/**/*.test.ts'], testTimeout: 20000, hookTimeout: 30000 } },
    ],
  },
});
