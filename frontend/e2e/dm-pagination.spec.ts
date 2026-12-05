import { expect, test, type Page, type TestInfo } from "@playwright/test";

type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  authorUsername: string;
  rank: string;
  text: string;
  createdAt: string;
  status: "sent";
};

const history: Message[] = Array.from({ length: 120 }, (_, index) => ({
  id: `message-${String(index).padStart(3, "0")}`,
  conversationId: "dm1",
  senderId: "u2",
  authorUsername: "tunde-ade",
  rank: "nobis",
  text: `history-${String(index).padStart(3, "0")}`,
  createdAt: new Date(Date.UTC(2025, 0, 1, 0, 0, index)).toISOString(),
  status: "sent",
}));

async function authenticate(page: Page) {
  await page.context().addCookies([
    { name: "sq_session", value: "test", url: "http://localhost:3100" },
  ]);
}

function pageFor(cursor: string | null, direction: "before" | "after" | "latest", limit: number) {
  let start: number;
  let end: number;
  if (direction === "before") {
    const index = history.findIndex((message) => message.id === cursor);
    end = index;
    start = Math.max(0, end - limit);
  } else if (direction === "after") {
    const index = history.findIndex((message) => message.id === cursor);
    start = index + 1;
    end = Math.min(history.length, start + limit);
  } else {
    end = history.length;
    start = Math.max(0, end - limit);
  }
  const items = history.slice(start, end);
  const hasMore = direction === "after" ? end < history.length : start > 0;
  return {
    items,
    hasMore,
    nextCursor: hasMore
      ? direction === "after"
        ? items[items.length - 1]?.id ?? null
        : items[0]?.id ?? null
      : null,
  };
}

async function installHistoryRoute(page: Page, failFirstOlder = false) {
  const requests: { before?: string; after?: string; limit: number }[] = [];
  let shouldFail = failFirstOlder;
  await page.route("**/api/healthz", (route) => route.fulfill({ status: 200 }));
  await page.route("**/api/dm/conversations/dm1/messages**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const before = params.get("before") ?? undefined;
    const after = params.get("after") ?? undefined;
    const limit = Number(params.get("limit") ?? 30);
    requests.push({ before, after, limit });
    if (before && shouldFail) {
      shouldFail = false;
      await route.fulfill({ status: 503, body: "unavailable" });
      return;
    }
    const direction = before ? "before" : after ? "after" : "latest";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(pageFor(before ?? after ?? null, direction, limit)),
    });
  });
  return requests;
}

test.describe("DM history pagination", () => {
  test.skip(process.env.PLAYWRIGHT_MOCK_MESSAGES !== "false", "requires real API client with a routed test response");

  for (const viewport of [
    { width: 390, height: 844, label: "mobile" },
    { width: 1280, height: 800, label: "desktop" },
  ]) {
    test(`${viewport.label}: explicit older-page loading and scroll anchoring`, async ({ page }, testInfo: TestInfo) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await authenticate(page);
      const requests = await installHistoryRoute(page);
      await page.goto("/dm/dm1");

      const list = page.getByTestId("dm-message-list");
      await expect(page.getByText(/^history-\d{3}$/)).toHaveCount(30);
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({ limit: 30 });
      await page.screenshot({ path: testInfo.outputPath(`${viewport.label}-latest-30.png`) });

      await list.evaluate((element: HTMLElement) => { element.scrollTop = 0; });
      await expect(page.getByRole("button", { name: "See older messages" })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`${viewport.label}-latest-30-with-button.png`) });
      await page.waitForTimeout(150);
      expect(requests).toHaveLength(1);
      await page.evaluate(() => { window.dispatchEvent(new Event("focus")); });
      await page.waitForTimeout(150);
      expect(requests).toHaveLength(1);
      let anchorY = await page.getByText("history-090").evaluate((element) => element.getBoundingClientRect().top);

      for (let click = 0; click < 5; click += 1) {
        await page.getByRole("button", { name: "See older messages" }).click();
        await expect(page.getByText(/^history-\d{3}$/)).toHaveCount(Math.min(30 + (click + 1) * 20, 120));
        expect(requests[click + 1]).toMatchObject({ limit: 20 });
        if (click === 2) {
          await list.evaluate((element: HTMLElement) => { element.scrollTop = 0; });
          await page.screenshot({ path: testInfo.outputPath(`${viewport.label}-history-90-with-button.png`) });
        }
        if (click === 0) {
          const newAnchorY = await page.getByText("history-090").evaluate((element) => element.getBoundingClientRect().top);
          expect(Math.abs(newAnchorY - anchorY)).toBeLessThanOrEqual(2);
        }
        if (click < 4) {
          await list.evaluate((element: HTMLElement) => { element.scrollTop = 0; });
          await expect(page.getByRole("button", { name: "See older messages" })).toBeVisible();
        }
        anchorY = await page.getByText("history-090").evaluate((element) => element.getBoundingClientRect().top);
      }

      expect(requests).toHaveLength(6);
      expect(requests.slice(1).map((request) => request.before)).toEqual([
        "message-090",
        "message-070",
        "message-050",
        "message-030",
        "message-010",
      ]);
      await expect(page.getByRole("button", { name: "See older messages" })).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath(`${viewport.label}-history-120.png`) });
    });
  }

  test("failed older fetch keeps loaded messages and offers Retry", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await authenticate(page);
    const requests = await installHistoryRoute(page, true);
    await page.goto("/dm/dm1");
    const list = page.getByTestId("dm-message-list");
    await expect(page.getByText(/^history-\d{3}$/)).toHaveCount(30);
    await list.evaluate((element: HTMLElement) => { element.scrollTop = 0; });
    await page.getByRole("button", { name: "See older messages" }).click();
    await expect(page.getByRole("button", { name: "Retry loading older messages" })).toContainText("Retry");
    await expect(page.getByText(/^history-\d{3}$/)).toHaveCount(30);
    await page.getByRole("button", { name: "Retry loading older messages" }).click();
    await expect(page.getByText(/^history-\d{3}$/)).toHaveCount(50);
    expect(requests.map((request) => request.limit)).toEqual([30, 20, 20]);
  });
});
