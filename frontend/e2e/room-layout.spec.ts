import { test, expect, type Page } from "@playwright/test";

const composer = (page: Page) => page.getByRole("combobox", { name: "Message" }).locator("xpath=ancestor::div[contains(@class,'border-t')][1]");
const composerPanel = (page: Page) => page.locator("[data-route-screen] .border-t.bg-bg-2").last();
const list = (page: Page) => page.locator("[data-route-screen] .overflow-auto").first();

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
        await page.getByRole("combobox", { name: "Message" }).focus();
        await page.waitForTimeout(300);
        const box = await composer(page).boundingBox();
        const h = viewport.height * 0.55;
        expect(h - (box!.y + box!.height)).toBeLessThanOrEqual(8);
      });
    }

    for (const [label, viewport] of [
      ["1280x800", { width: 1280, height: 800 }],
      ["1440x900", { width: 1440, height: 900 }],
      ["768x1024", { width: 768, height: 1024 }],
      ["390x844", { width: 390, height: 844 }],
      ["360x740", { width: 360, height: 740 }],
    ] as const) {
      test.describe(`room composer ${label}`, () => {
        test.use({ viewport });

        for (const route of [
          "/dm/dm1",
          "/c/ai-circle/general",
          "/c/web3-club/general",
          "/c/ai-circle/showcase",
          "/c/web3-club/projects",
        ]) {
          test(`${route} composer stays at the bottom`, async ({ page }) => {
            await open(page, route);
            const panel = composerPanel(page);
            await expect(panel).toBeVisible();
            const box = await panel.boundingBox();
            expect(box).not.toBeNull();
            expect(viewport.height - (box!.y + box!.height)).toBeLessThanOrEqual(8);

            const listBox = await list(page).boundingBox();
            expect(listBox).not.toBeNull();
            expect(listBox!.y + listBox!.height).toBeLessThanOrEqual(box!.y + 1);
            const metrics = await list(page).evaluate((el) => ({
              scrollHeight: el.scrollHeight,
              clientHeight: el.clientHeight,
              overflowY: getComputedStyle(el).overflowY,
              scrollTop: el.scrollTop,
            }));
            expect(metrics.overflowY).toBe("auto");
            if (route === "/c/web3-club/general") {
              expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
            }
            if (route === "/c/ai-circle/general") {
              const firstMessage = await page.getByTestId("message-row").first().boundingBox();
              expect(firstMessage).not.toBeNull();
              expect(firstMessage!.y).toBeGreaterThanOrEqual(listBox!.y - 1);
              expect(firstMessage!.y - listBox!.y).toBeLessThan(240);
              expect(metrics.scrollTop).toBe(0);
            }
          });
        }

        for (const route of ["/c/ai-circle/announcements", "/c/ai-circle/guidelines"]) {
          test(`${route} read-only content fills above its footer`, async ({ page }) => {
            await open(page, route);
            await expect(page.getByRole("combobox", { name: "Message" })).toHaveCount(0);
            const footer = composerPanel(page);
            await expect(footer).toBeVisible();
            const footerBox = await footer.boundingBox();
            const listBox = await list(page).boundingBox();
            expect(footerBox).not.toBeNull();
            expect(listBox).not.toBeNull();
            expect(viewport.height - (footerBox!.y + footerBox!.height)).toBeLessThanOrEqual(8);
            expect(listBox!.y + listBox!.height).toBeLessThanOrEqual(footerBox!.y + 1);
          });
        }
      });
    }

    test("/c/ai-circle/announcements read-only fills to bottom", async ({ page }) => {
      await open(page, "/c/ai-circle/announcements");
      await expect(page.getByRole("combobox", { name: "Message" })).toHaveCount(0);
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