import { defineConfig, devices } from "@playwright/test";

/**
 * Whole workflows in a real browser, against production builds: a router bug
 * that only shows there once left a cancelled booking looking booked.
 *
 *   npm run test:e2e         the demo; needs nothing but Chrome
 *   npm run test:e2e:stack   real sign-in and database; needs the local stack
 *   npm run pictures         takes the pictures in docs/images again
 *
 * They build into .next, so run one at a time.
 */
const demo = {
  use: { ...devices["Desktop Chrome"], channel: "chrome", baseURL: "http://localhost:3110" },
  webServer: {
    // Wednesday, June 17, 2026 at 1 PM in Los Angeles, on every run.
    command: "node scripts/demo.mjs --port 3110 --clock 2026-06-17T20:00:00Z",
    url: "http://localhost:3110",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
};

export default defineConfig({
  forbidOnly: !!process.env.CI,
  // A test that only passes on a second try has found something.
  retries: 0,
  workers: 2,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    // The Chrome that is installed already, here and on GitHub's runners.
    channel: "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "demo", testDir: "e2e/demo", ...demo },
    { name: "pictures", testDir: "e2e/pictures", default: false, ...demo },
    {
      name: "stack",
      testDir: "e2e/stack",
      // Only when asked for: it needs Docker and `npm run stack` first.
      default: false,
      use: { ...devices["Desktop Chrome"], channel: "chrome", baseURL: "http://localhost:3120" },
      webServer: {
        command: "npm run stack:serve -- --port 3120 --unreliable-api 3121",
        url: "http://localhost:3120",
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
    },
  ],
});
