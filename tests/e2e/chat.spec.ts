/**
 * E2E smoke tests — Chat flow.
 * Covers: project creation → chat page load → thread list visible.
 *
 * Prerequisites:
 *   - Dev server running at PLAYWRIGHT_BASE_URL (default: http://localhost:3000)
 *   - Valid NEXTAUTH session / test user configured (see tests/e2e/README.md)
 *
 * Run: npm run test:e2e
 */
import { expect, test } from "@playwright/test";

// NOTE: These are STRUCTURAL PLACEHOLDERS.
// Uncomment and fill in selectors as you implement the real flows.

test.describe("Chat smoke", () => {
  test.skip("project creation page loads", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Krum/i);
  });

  test.skip("chat page loads with thread list", async ({ page }) => {
    // TODO: navigate to a known project chat and assert sidebar visible
    await page.goto("/chat");
    await expect(page.getByRole("navigation")).toBeVisible();
  });
});
