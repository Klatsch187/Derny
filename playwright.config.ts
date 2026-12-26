import { defineConfig, devices } from '@playwright/test';

/**
 * Runs against the production build in an installed Chrome.
 * Point CHROME_PATH at another Chrome or Chromium if yours isn't in the usual place.
 */
const executablePath = process.env.CHROME_PATH;

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'tests/e2e/out',
  timeout: 60_000,
  workers: 2,
  reporter: [['list']],
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:4173',
    ...(executablePath ? {} : { channel: 'chrome' }),
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      // The tests bring a Strava of their own, and the real one shouldn't notice them.
      args: ['--host-resolver-rules=MAP *.strava.com ~NOTFOUND'],
    },
  },
  webServer: { command: 'npm run build && npm run preview', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
