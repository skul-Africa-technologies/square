import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const oneConversation = {
  id: "dm-test",
  participant: { id: "u2", username: "tunde-ade", rank: "nobis" },
  lastMessage: "See you soon",
  lastMessageAt: "2026-12-04T01:00:00.000Z",
  unreadCount: 0,
};

const screens = [
  { name: "home", path: "/home", waitFor: "Discover" },
  { name: "messages-empty", path: "/messages", waitFor: "No conversations yet." },
  { name: "messages-short", path: "/messages", waitFor: "#tunde-ade", conversations: [oneConversation] },
  { name: "messages-items", path: "/messages", waitFor: "#tunde-ade", conversations: Array.from({ length: 20 }, (_, i) => ({ ...oneConversation, id: `dm-${i}`, lastMessage: `Message ${i}` })) },
  { name: "explore", path: "/explore", waitFor: "Explore" },
  { name: "settings", path: "/settings", waitFor: "Settings" },
  { name: "community-list", path: "/c/web3-club", waitFor: "Web3 Club" },
] as const;

async function authenticate(page: Page) {
  await page.context().addCookies([
    { name: "sq_session", value: "test", url: `http://${process.env.PLAYWRIGHT_HOST || "localhost"}:${process.env.PLAYWRIGHT_PORT || "3100"}` },
  ]);
}

test("mobile account bar stays pinned while content scrolls", async ({ page }) => {
  test.setTimeout(240_000);
  const output = process.env.MOBILE_LAYOUT_SHOT_DIR || "test-results/mobile-layout";
  mkdirSync(output, { recursive: true });
  let conversations: unknown[] = [];
  await page.route("**/api/dm/conversations", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ items: conversations, page: { next: null, prev: null } }),
  }));

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 360, height: 740 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    for (const screen of screens) {
      conversations = "conversations" in screen ? [...screen.conversations] : [];

      await authenticate(page);
      await page.goto(screen.path, { waitUntil: "domcontentloaded" });
      await expect(page.locator(viewport.width < 768 ? ".mobile-shell" : ".shell-grid")).toBeVisible();
      if (screen.name === "home") {
        await expect(viewport.width < 768 ? page.locator('button[aria-label="Discover"]') : page.getByRole("heading", { name: "Discover" })).toBeVisible();
      } else if (screen.name.startsWith("messages-")) {
        await expect(page.getByText(screen.waitFor).last()).toBeVisible();
      } else if (screen.name === "explore" || screen.name === "settings") {
        await expect(page.getByRole("heading", { name: screen.waitFor, exact: true })).toBeVisible();
      } else {
        await expect(page.getByText(screen.waitFor).last()).toBeVisible();
      }
      await page.evaluate(() => document.fonts.ready);
      if (viewport.width < 768 && screen.name === "home") {
        const themeColors = await page.locator('meta[name="theme-color"]').evaluateAll((metas) =>
          metas.map((meta) => ({
            content: meta.getAttribute("content"),
            media: meta.getAttribute("media"),
          })),
        );
        expect(themeColors).toEqual([
          { content: "#0B0D0B", media: "(prefers-color-scheme: dark)" },
          { content: "#0B0D0B", media: "(prefers-color-scheme: light)" },
        ]);
      }
      await page.screenshot({
        path: join(output, `${screen.name}-${viewport.width}x${viewport.height}.png`),
        fullPage: false,
      });

      if (viewport.width >= 768) {
        await expect(page.getByTestId("mobile-user-bar")).toHaveCount(0);
        continue;
      }

      const bar = page.getByTestId("mobile-user-bar");
      await expect(bar).toBeVisible();
      const bottomPosition = await bar.evaluate((element) => {
        const pill = element.querySelector<HTMLElement>(":scope > div:last-child");
        if (!pill) throw new Error("Mobile user bar pill is missing");
        const rect = pill.getBoundingClientRect();
        return {
          gap: window.innerHeight - rect.bottom,
          padding: Number.parseFloat(getComputedStyle(element).paddingBottom),
        };
      });
      expect(Math.abs(bottomPosition.gap - bottomPosition.padding)).toBeLessThanOrEqual(2);
      expect(bottomPosition.padding).toBeGreaterThanOrEqual(12);

      const scrollArea = screen.name.startsWith("messages-") || screen.name === "home"
        ? page.getByTestId("mobile-dashboard-scroll")
        : screen.name === "settings"
            ? page.locator(".mobile-sheet-content [class*='overflow-y-auto']").first()
            : page.getByTestId("mobile-content-scroll");
      const pill = bar.locator(":scope > div:last-child");
      const originalBarBox = await pill.boundingBox();
      await scrollArea.evaluate((element) => {
        if (element.scrollHeight <= element.clientHeight) {
          const filler = document.createElement("div");
          filler.style.height = "1200px";
          filler.setAttribute("aria-hidden", "true");
          element.append(filler);
        }
        element.scrollTop = 100;
      });
      await expect.poll(() => scrollArea.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      const scrolledBarBox = await pill.boundingBox();
      expect(scrolledBarBox?.y).toBe(originalBarBox?.y);
      expect(scrolledBarBox?.height).toBe(originalBarBox?.height);
    }
  }
});
