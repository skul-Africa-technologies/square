import { expect, test, type Page } from "@playwright/test";

const conversations = (items: unknown[]) => ({
  items,
  page: { next: null, prev: null },
});

const oneConversation = {
  id: "dm-test",
  participant: { id: "u2", username: "tunde-ade", rank: "nobis" },
  lastMessage: "See you soon",
  lastMessageAt: "2026-12-04T01:00:00.000Z",
  unreadCount: 0,
};

async function authenticate(page: Page) {
  await page.context().addCookies([
    { name: "sq_session", value: "test", url: "http://localhost:3100" },
  ]);
}

test.describe("Direct Messages query states", () => {
  test.beforeEach(async ({ page }) => {
    await authenticate(page);
  });

  test("loading resolves to the conversation list", async ({ page }) => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/api/dm/conversations", async (route) => {
      await pending;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(conversations([oneConversation])),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/messages", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".left-panel-fixed .animate-pulse").first()).toBeVisible();
    release();
    await expect(page.getByText("#tunde-ade").first()).toBeVisible();
  });

  test("loading resolves to the empty state", async ({ page }) => {
    await page.route("**/api/dm/conversations", (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(conversations([])),
    }));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/messages", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("No conversations yet.")).toBeVisible();
  });

  test("a 500 shows Retry within 12 seconds and Retry makes one request", async ({ page }) => {
    let requests = 0;
    await page.route("**/api/dm/conversations", async (route) => {
      requests += 1;
      if (requests <= 2) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "internal_error", message: "Unavailable" } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(conversations([])),
      });
    });

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      requests = 0;
      await page.setViewportSize(viewport);
      await page.goto("/messages", { waitUntil: "domcontentloaded" });
      const error = page.getByRole("alert").filter({ hasText: "Could not load messages." }).first();
      await expect(error).toBeVisible({ timeout: 12_000 });
      await expect(error.getByRole("button", { name: "Retry" })).toBeVisible();
      await expect.poll(() => requests).toBe(2);
      await error.getByRole("button", { name: "Retry" }).click();
      await expect(page.getByText("No conversations yet.")).toBeVisible();
      expect(requests).toBe(3);
    }
  });
});
