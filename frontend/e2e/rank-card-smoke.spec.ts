import { test, expect } from "@playwright/test";

test.describe("dev rank card smoke", () => {
  test.beforeEach(async ({ page }) => {
    await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
  });

  for (const rank of ["nobis", "validator", "infinity"]) {
    test(`renders ${rank} card`, async ({ page }) => {
      await page.goto(`http://localhost:3100/dev/rank-card/${rank}`);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("#rname")).toContainText(rank.charAt(0).toUpperCase() + rank.slice(1));
    });
  }
});