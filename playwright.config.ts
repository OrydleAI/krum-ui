import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E configuration for Krum-ui.
 * Docs: https://playwright.dev/docs/test-configuration
 *
 * Run: npm run test:e2e
 * CI:  npm run test:ci (runs vitest + playwright)
 *
 * NOTE: Requires a running dev/preview server at PLAYWRIGHT_BASE_URL or default localhost:3010.
 */

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3010";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ["html", { outputFolder: "playwright-report" }],
    ["list"],
  ],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },

  // Run only Chromium locally; extend to Firefox/WebKit in nightly CI
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    // Uncomment for cross-browser coverage in CI:
    // { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    // { name: "webkit",  use: { ...devices["Desktop Safari"] }  },
  ],

  // Automatically start the Next.js dev server before E2E if not already running
  // webServer: {
  //   command: "npm run dev",
  //   url: baseURL,
  //   reuseExistingServer: !process.env.CI,
  //   timeout: 120_000,
  // },
});
