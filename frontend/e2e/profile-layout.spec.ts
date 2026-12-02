import { test, expect, type Page } from "@playwright/test";

const VIEWPORTS = [
  [1440, 900],
  [1280, 800],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [360, 740],
  [320, 568],
] as const;

async function open(page: Page, route: string) {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
  await page.goto(route);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
}

const left = (b: { x: number } | null) => b!.x;
const right = (b: { x: number; width: number } | null) => b!.x + b!.width;

for (const [w, h] of VIEWPORTS) {
  test.describe(`profile ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });

    test("own overview spacing and alignment", async ({ page }) => {
      await open(page, "/profile");
      const header = await page.getByTestId("profile-header").boundingBox();
      const banner = await page.locator('[data-testid="profile-banner"]:visible').boundingBox();
      const desktop = w >= 768;
      expect(banner!.y - (header!.y + header!.height)).toBeGreaterThanOrEqual(desktop ? 20 : 12);
      expect(Math.round(header!.height)).toBe(56);

      const container = await page.locator("[data-profile-container]").boundingBox();
      const inset = w >= 1024 ? 24 : w >= 768 ? 20 : 12;
      const contentLeft = container!.x + inset;
      const contentRight = container!.x + container!.width - inset;
      const stats = await page.getByTestId("profile-stats").boundingBox();
      const tabs = await page.locator(`[data-testid="${desktop ? "profile-tabs-desktop" : "profile-tabs-mobile"}"]:visible`).boundingBox();
      const card = await page.locator('[role="tabpanel"]').boundingBox();
      for (const b of [banner, stats, tabs, card]) {
        expect(Math.abs(left(b) - contentLeft)).toBeLessThanOrEqual(1);
        expect(Math.abs(right(b) - contentRight)).toBeLessThanOrEqual(1);
      }

      const name = await page.getByTestId("profile-name").boundingBox();
      const avatar = await page.locator(`[data-testid="${w >= 768 ? "profile-avatar-desktop" : "profile-avatar-mobile"}"]:visible`).boundingBox();
      expect(Math.abs(left(name) - left(avatar))).toBeLessThanOrEqual(1);

      const tiles = await page.getByTestId("profile-stat").all();
      const widths = await Promise.all(tiles.map(t => t.boundingBox().then(b => b!.width)));
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);

      const radius = await page.locator('[data-testid="profile-banner"]:visible').evaluate(el => getComputedStyle(el).borderRadius);
      expect(radius).toBe("16px");

      await page.evaluate(() => {
        const root = document.querySelector<HTMLElement>('[data-testid="profile-page"]');
        const scroller = document.querySelector<HTMLElement>(".mobile-sheet-content");
        if (root && getComputedStyle(root).overflowY === "auto") root.scrollTop = root.scrollHeight;
        else if (scroller) scroller.scrollTop = scroller.scrollHeight;
      });
      await page.waitForTimeout(300);
      const lastCard = await page.locator('[role="tabpanel"] section').last().boundingBox();
      expect(lastCard!.y + lastCard!.height).toBeLessThanOrEqual(h - 24);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);

      if (await page.locator(".font-kaushan").count()) {
        const family = await page.locator(".font-kaushan").first().evaluate(el => getComputedStyle(el).fontFamily);
        expect(family.toLowerCase()).toContain("kaushan");
      }
    });

    test("other profile alignment", async ({ page }) => {
      await open(page, "/u/tunde-ade");
      const container = await page.locator("[data-profile-container]").boundingBox();
      const inset = w >= 1024 ? 24 : w >= 768 ? 20 : 12;
      const contentLeft = container!.x + inset;
      const contentRight = container!.x + container!.width - inset;
      const banner = await page.locator('[data-testid="profile-banner"]:visible').boundingBox();
      const stats = await page.getByTestId("profile-stats").boundingBox();
      const card = await page.locator('[role="tabpanel"]').boundingBox();
      for (const b of [banner, stats, card]) {
        expect(Math.abs(left(b) - contentLeft)).toBeLessThanOrEqual(1);
        expect(Math.abs(right(b) - contentRight)).toBeLessThanOrEqual(1);
      }
    });
  });
}

test.describe("desktop tabs", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("segmented bar, keyboard and sticky", async ({ page }) => {
    await open(page, "/profile");
    const tabs = page.locator('[data-testid="profile-tabs-desktop"]:visible');
    const buttons = tabs.getByRole("tab");
    await expect(buttons).toHaveCount(5);
    const widths = await Promise.all(await buttons.all().then(bs => bs.map(b => b.boundingBox().then(x => x!.width))));
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    const active = tabs.locator('[aria-selected="true"]');
    const style = await active.evaluate(el => ({ bg: getComputedStyle(el).backgroundColor, border: getComputedStyle(el).borderColor }));
    expect(style.bg).toBe("rgb(40, 49, 40)");
    expect(style.border).toContain("56, 192, 255");

    await active.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(/tab=people/);
    await expect(tabs.locator('[aria-selected="true"]')).toContainText("People");

    await page.getByTestId("profile-page").evaluate(el => (el as HTMLElement).scrollTop = (el as HTMLElement).scrollHeight);
    await page.waitForTimeout(300);
    const bar = await tabs.boundingBox();
    expect(await tabs.evaluate(el => getComputedStyle(el).position)).toBe("sticky");
    expect(bar!.y).toBeGreaterThanOrEqual(56);
    expect(bar!.y + bar!.height).toBeLessThanOrEqual(800);
  });
});

test.describe("mobile tabs", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("44px hit areas and scrollable", async ({ page }) => {
    await open(page, "/profile");
    const tabs = page.locator('[data-testid="profile-tabs-mobile"]:visible');
    const first = await tabs.getByRole("tab").first().boundingBox();
    expect(Math.round(first!.height)).toBe(44);
    const scrollable = await tabs.evaluate(el => el.scrollWidth > el.clientWidth);
    expect(scrollable).toBe(true);
  });
});

test("320px actions wrap and no overflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, "/profile");
  const name = await page.getByTestId("profile-name").boundingBox();
  const actions = await page.getByRole("link", { name: "Edit profile" }).boundingBox();
  expect(actions!.y).toBeGreaterThanOrEqual(name!.y);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});