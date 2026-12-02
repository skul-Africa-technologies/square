import { test, expect, type Page } from "@playwright/test";

const composer = (page: Page) => page.getByRole("textbox", { name: "Message" }).locator("xpath=ancestor::div[contains(@class,'border-t')][1]");
const list = (page: Page) => page.locator(".mobile-sheet-content .overflow-auto").first();

async function open(page: Page, route: string) {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
  await page.goto(route);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

for (const [label, viewport] of [
  ["390x844", { width: 390, height: 844 }],
  ["360x740", { width: 360, height: 740 }],
  ["412x915", { width: 412, height: 915 }],
] as const) {
  test.describe(`room ${label}`, () => {
    test.use({ viewport });

    for (const route of ["/dm/dm1", "/c/web3-club/general"]) {
      test(`${route} composer at bottom, one 56px header`, async ({ page }) => {
        await open(page, route);
        const box = await composer(page).boundingBox();
        expect(box).not.toBeNull();
        expect(viewport.height - (box!.y + box!.height)).toBeLessThanOrEqual(8);

        const headers = page.locator("header:visible");
        await expect(headers).toHaveCount(1);
        const hb = await headers.first().boundingBox();
        expect(Math.round(hb!.height)).toBe(56);

        const metrics = await list(page).evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, oy: getComputedStyle(el).overflowY }));
        expect(metrics.sh).toBeGreaterThan(metrics.ch);
        expect(metrics.oy).toBe("auto");

        await list(page).evaluate((el) => el.scrollTo(0, 0));
        const first = await page.getByTestId("message-row").first().boundingBox();
        const lb = await list(page).boundingBox();
        expect(first!.y).toBeGreaterThanOrEqual(lb!.y - 1);

        await list(page).evaluate((el) => el.scrollTo(0, el.scrollHeight));
        const last = await page.getByTestId("message-row").last().boundingBox();
        expect(last!.y + last!.height).toBeLessThanOrEqual(lb!.y + lb!.height + 1);
      });

      test(`${route} keyboard keeps composer above the fold`, async ({ page }) => {
        await open(page, route);
        await page.setViewportSize({ width: viewport.width, height: Math.round(viewport.height * 0.55) });
        await page.getByRole("textbox", { name: "Message" }).focus();
        await page.waitForTimeout(300);
        const box = await composer(page).boundingBox();
        const h = viewport.height * 0.55;
        expect(h - (box!.y + box!.height)).toBeLessThanOrEqual(8);
      });
    }

    test("/c/ai-circle/announcements read-only fills to bottom", async ({ page }) => {
      await open(page, "/c/ai-circle/announcements");
      await expect(page.getByRole("textbox", { name: "Message" })).toHaveCount(0);
      const headers = page.locator("header:visible");
      await expect(headers).toHaveCount(1);
      const hb = await headers.first().boundingBox();
      expect(Math.round(hb!.height)).toBe(56);
      const rows = page.getByTestId("message-row");
      const last = await rows.last().boundingBox();
      const lb = await list(page).boundingBox();
      expect(last!.y + last!.height).toBeLessThanOrEqual(lb!.y + lb!.height + 1);
      expect(lb!.y + lb!.height).toBeLessThanOrEqual(viewport.height + 1);
    });
  });
}