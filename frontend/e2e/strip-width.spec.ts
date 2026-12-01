import { test, expect, type Page } from "@playwright/test";

const SCREENS = [
  { name: "Home", path: "/home" },
  { name: "Messages", path: "/messages" },
  { name: "Explore", path: "/explore" },
  { name: "Profile", path: "/u/amaka-eze" },
  { name: "Rank", path: "/profile/rank" },
  { name: "Settings", path: "/settings" },
];
const ROOM = "/c/web3-club/general";

async function auth(page: Page) {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
}

async function stripBox(page: Page) {
  return page.locator('[data-testid="strip"]').boundingBox();
}
async function sheetBox(page: Page) {
  return page.locator('[data-testid="mobile-sheet"]').boundingBox();
}

for (const vp of [
  { w: 390, h: 844, strip: 56 },
  { w: 360, h: 740, strip: 56 },
  { w: 320, h: 568, strip: 52 },
]) {
  test.describe(`strip ${vp.w}x${vp.h}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await auth(page);
    });

    for (const s of SCREENS) {
      test(`${s.name}: strip ${vp.strip}, sheet offset+width`, async ({ page }) => {
        await page.goto(s.path);
        await page.waitForLoadState("networkidle");
        const strip = await stripBox(page);
        expect(Math.round(strip!.width)).toBe(vp.strip);
        const sheet = await sheetBox(page);
        expect(Math.round(sheet!.x)).toBe(vp.strip);
        expect(Math.round(sheet!.width)).toBe(vp.w - vp.strip);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      });
    }

    test("community assets page: strip width", async ({ page }) => {
      await page.goto(ROOM);
      await page.waitForLoadState("networkidle");
      const strip = await stripBox(page);
      expect(Math.round(strip!.width)).toBe(vp.strip);
    });

    test("strip icons have >=44x44 hit area", async ({ page }) => {
      await page.goto("/home");
      await page.waitForLoadState("networkidle");
      const icons = page.locator('[data-testid="strip-icon"]');
      const n = await icons.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const b = await icons.nth(i).boundingBox();
        expect(b!.width).toBeGreaterThanOrEqual(44);
        expect(b!.height).toBeGreaterThanOrEqual(44);
      }
    });

    test("badges stay inside the strip bounds", async ({ page }) => {
      await page.goto("/home");
      await page.waitForLoadState("networkidle");
      const strip = await stripBox(page);
      const badges = page.locator('[data-testid="strip-icon"] span[data-state]');
      const n = await badges.count();
      for (let i = 0; i < n; i++) {
        const b = await badges.nth(i).boundingBox();
        expect(b!.x).toBeGreaterThanOrEqual(strip!.x - 1);
        expect(b!.x + b!.width).toBeLessThanOrEqual(strip!.x + strip!.width + 1);
      }
    });

    test("opened strip translates the sheet by the strip width", async ({ page }) => {
      await page.goto(ROOM);
      await page.waitForLoadState("networkidle");
      const closed = await sheetBox(page);
      await page.getByRole("button", { name: /Open communities/i }).click();
      await page.waitForTimeout(400);
      const opened = await sheetBox(page);
      expect(Math.round(opened!.x - closed!.x)).toBe(vp.strip);
    });
  });
}

test("screenshots after (Home, Profile, Rank @390)", async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [name, path] of [["home", "/home"], ["profile", "/u/amaka-eze"], ["rank", "/profile/rank"]] as const) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `test-results/strip-after-${name}-390.png` });
  }
});