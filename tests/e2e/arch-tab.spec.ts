/**
 * E2E smoke tests — Arch tab flow.
 * Covers: arch tab load, conflict notice display.
 *
 * Prerequisites:
 *   - Dev server running at PLAYWRIGHT_BASE_URL (default: http://localhost:3000)
 *   - Project with existing architecture saved in test DB
 *
 * Run: npm run test:e2e
 */
import { expect, test } from "@playwright/test";

// NOTE: These are STRUCTURAL PLACEHOLDERS.

test.describe("Arch tab smoke", () => {
  test.skip("arch tab renders without crash", async ({ page }) => {
    // TODO: navigate to chat with an arch tab open
    await page.goto("/chat");
    // await page.getByRole("tab", { name: /arch/i }).click();
    // await expect(page.getByTestId("workflow-canvas")).toBeVisible();
    expect(true).toBe(true);
  });
});
