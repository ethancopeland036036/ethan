import { defineConfig, devices } from '@playwright/test';

/**
 * Drives the real app (its web build) against the local Supabase stack. Each "phone" is a separate
 * browser context with its own storage and guest session. Run `npm run test:e2e:build` first.
 */
export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results',
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:8090', trace: 'retain-on-failure', ...devices['Pixel 7'] },
  webServer: [{ command: 'node tests/e2e/serve.mjs apps/admin/dist 8092', cwd: '../..', url: 'http://127.0.0.1:8092', reuseExistingServer: true }, { command: `node tests/e2e/serve.mjs ${process.env.E2E_DIR ?? 'apps/mobile/dist'} 8090`, cwd: '../..', url: 'http://127.0.0.1:8090', reuseExistingServer: true }],
  projects: [
    { name: 'app', testIgnore: /(ads|admin)\.spec/ },
    // These change settings for everyone, so they run one after the other once the rest is done.
    { name: 'ads', testMatch: /ads\.spec/, dependencies: ['app'] },
    { name: 'admin', testMatch: /admin\.spec/, dependencies: ['ads'] },
  ],
});
