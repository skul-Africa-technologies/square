import { test, expect, type Page } from "@playwright/test";

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
];

async function auth(page: Page) {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
}

function strip(page: Page) {
  return page.getByTestId("strip");
}
function profileBtn(page: Page) {
  return strip(page).getByRole("button", { name: "My profile" });
}
function userBar(page: Page) {
  return page.locator(".left-panel-user-panel");
}

for (const vp of VIEWPORTS) {
  test.describe(`desktop ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test("strip bottom shows profile hex and no EX text", async ({ page }) => {
      await auth(page);
      await page.goto("/home");
      await expect(profileBtn(page)).toBeVisible();
      await expect(strip(page).getByText("EX", { exact: true })).toHaveCount(0);
      // Profile hex is the last strip icon.
      const icons = strip(page).getByTestId("strip-icon");
      await expect(icons.last()).toHaveAttribute("aria-label", "My profile");
    });

    test("clicking profile hex opens /profile with Edit profile", async ({ page }) => {
      await auth(page);
      await page.goto("/home");
      await profileBtn(page).click();
      await expect(page).toHaveURL(/\/profile$/);
      await expect(page.getByRole("link", { name: "Edit profile" })).toBeVisible();
    });

    test("tooltip appears on hover and focus", async ({ page }) => {
      await auth(page);
      await page.goto("/home");
      const tip = page.getByRole("tooltip");
      await expect(tip).toHaveText("Profile");
      await profileBtn(page).hover();
      await expect(tip).toHaveCSS("opacity", "1");
      await page.mouse.move(0, 0);
      await profileBtn(page).focus();
      await expect(tip).toHaveCSS("opacity", "1");
    });

    test("active ring on /profile and /profile/rank, not on Home", async ({ page }) => {
      await auth(page);
      await page.goto("/home");
      await expect(profileBtn(page)).not.toHaveAttribute("data-testid-active", "true");
      await expect(profileBtn(page)).not.toHaveAttribute("aria-current", "page");
      await page.goto("/profile");
      await expect(profileBtn(page)).toHaveAttribute("data-testid-active", "true");
      await expect(profileBtn(page)).toHaveAttribute("aria-current", "page");
      await page.goto("/profile/rank");
      await expect(profileBtn(page)).toHaveAttribute("data-testid-active", "true");
    });

    test("user bar avatar/name opens profile, gear opens settings", async ({ page }) => {
      await auth(page);
      await page.goto("/explore");
      await userBar(page).getByRole("link", { name: "My profile" }).click();
      await expect(page).toHaveURL(/\/profile$/);
      await page.goto("/explore");
      await userBar(page).getByRole("link", { name: "Settings" }).click();
      await expect(page).toHaveURL(/\/settings$/);
    });

    test("Explore still reachable from left panel", async ({ page }) => {
      await auth(page);
      await page.goto("/home");
      const explore = page.locator(".left-panel-fixed").getByRole("link", { name: "Explore" }).first();
      await expect(explore).toBeVisible();
      await explore.click();
      await expect(page).toHaveURL(/\/explore$/);
    });

    test("keyboard focus ring reaches profile and settings buttons", async ({ page }) => {
      await auth(page);
      await page.goto("/explore");
      const createBtn = strip(page).getByRole("button", { name: "Create a community" });
      await createBtn.focus();
      await page.keyboard.press("Tab");
      await expect(profileBtn(page)).toBeFocused();
      const outline = await profileBtn(page).evaluate((el) => getComputedStyle(el).outlineStyle);
      expect(outline).toBe("solid");

      const nameLink = userBar(page).getByRole("link", { name: "My profile" });
      await nameLink.focus();
      await expect(nameLink).toBeFocused();
      await page.keyboard.press("Tab"); // presence
      await page.keyboard.press("Tab"); // settings
      const gear = userBar(page).getByRole("link", { name: "Settings" });
      await expect(gear).toBeFocused();
      expect(await gear.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
    });

    test("no overlap or clipping at 768px", async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 800 });
      await auth(page);
      await page.goto("/home");
      const s = await strip(page).boundingBox();
      const b = await profileBtn(page).boundingBox();
      expect(s).not.toBeNull();
      expect(b).not.toBeNull();
      expect(b!.x).toBeGreaterThanOrEqual(s!.x - 1);
      expect(b!.x + b!.width).toBeLessThanOrEqual(s!.x + s!.width + 1);
      const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(pageOverflow).toBeLessThanOrEqual(1);
    });

    test("screenshots: strip bottom default/hover/active + user bar", async ({ page }) => {
      await auth(page);
      await page.goto("/home");
      const footer = strip(page).locator(".strip-footer");
      await footer.screenshot({ path: `test-results/profile-strip-${vp.width}-default.png` });
      await profileBtn(page).hover();
      await footer.screenshot({ path: `test-results/profile-strip-${vp.width}-hover.png` });
      await page.goto("/explore");
      await userBar(page).screenshot({ path: `test-results/profile-strip-${vp.width}-userbar.png` });
      await page.goto("/profile");
      await footer.screenshot({ path: `test-results/profile-strip-${vp.width}-active.png` });
    });
  });
}