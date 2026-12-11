// Browser tests on a laptop (Chrome) and an iPhone (Safari's WebKit engine at iPhone 15 size).
//   npm test             builds the site, then tests the local copy
//   npm run test:live    tests https://playtrotle.com (read-only: nothing is saved or tracked)
import { defineConfig, devices } from '@playwright/test';

const live = process.env.BASE_URL;
// TEST_PORT lets two checkouts run their tests at once without one testing the other's build.
const PORT = Number(process.env.TEST_PORT) || 4317;

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  // One retry, so a one-off timeout shows as "flaky" in the report instead of blocking a push.
  retries: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'test-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL: live || `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'laptop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
  ],
  webServer: live
    ? undefined
    : {
        command: `npx vite preview --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}`,
        // Never reuse a server already on the port: it may be another checkout serving a different build.
        // If the port is taken the run stops with "port in use"; pick another with TEST_PORT.
        reuseExistingServer: false,
        timeout: 180_000,
      },
});
