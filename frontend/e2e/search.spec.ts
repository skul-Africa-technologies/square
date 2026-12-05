import { test, expect } from "@playwright/test";

async function openSearch(page: import("@playwright/test").Page, route = "/search") {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
  await page.goto(route);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

test.describe("mobile search 390x844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("header, chips, rows and no overflow", async ({ page }) => {
    await openSearch(page);
    const back = page.getByRole("button", { name: "Back" });
    await expect(back).toBeVisible();
    const header = page.locator("header").first();
    expect(Math.round((await header.boundingBox())!.height)).toBe(56);
    const chip = page.getByRole("button", { name: "People" });
    expect(Math.round((await chip.boundingBox())!.height)).toBe(36);
    const row = page.getByRole("listitem").first();
    expect(Math.round((await row.boundingBox())!.height)).toBe(60);
    const radius = await row.evaluate(el => getComputedStyle(el).borderRadius);
    expect(radius).toBe("0px");
    const small = await page.evaluate(() => {
      const out: number[] = [];
      for (const el of document.querySelectorAll<HTMLElement>("header *, [role=region] *")) {
        if (!el.textContent?.trim()) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 12) out.push(fs);
      }
      return out;
    });
    expect(small).toEqual([]);
    await page.setViewportSize({ width: 320, height: 740 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("back returns to origin from Home and Messages", async ({ page }) => {
    await openSearch(page, "/home");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/\/search/);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/home/);

    await openSearch(page, "/messages");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/\/search/);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page).toHaveURL(/\/messages/);
  });

  test("typing filters, highlights and chips filter", async ({ page }) => {
    await openSearch(page);
    const box = page.getByRole("searchbox");
    await box.fill("tunde");
    await page.waitForTimeout(500);
    await expect(page.locator("mark").first()).toBeVisible();
    await expect(page.getByRole("listitem").first()).toContainText("tunde-ade");
    await page.getByRole("button", { name: "People" }).click();
    await page.waitForTimeout(300);
    await expect(page.getByRole("listitem").first()).toContainText("tunde-ade");
    await page.getByRole("button", { name: "Chats" }).click();
    await page.waitForTimeout(300);
    await expect(page.getByRole("listitem").first()).toContainText("tunde-ade");
  });

  test("a person found in search can be messaged from their profile", async ({ page }) => {
    await openSearch(page);
    await page.getByRole("searchbox").fill("tunde");
    await page.waitForTimeout(500);
    await page.getByRole("listitem").filter({ hasText: "tunde-ade" }).first().click();
    await expect(page).toHaveURL(/\/u\/tunde-ade$/);
    await page.getByRole("button", { name: /Message/ }).first().click();
    await expect(page).toHaveURL(/\/dm\/dm1\?focus=1$/);
    await expect(page.getByText("#tunde-ade").first()).toBeVisible();
  });

  test("recent searches save, remove and clear", async ({ page }) => {
    await openSearch(page);
    await page.getByRole("searchbox").fill("tunde");
    await page.waitForTimeout(500);
    await page.getByRole("listitem").first().click();
    await expect(page).toHaveURL(/\/(u|dm)\//);
    await openSearch(page);
    const recent = page.locator("section", { hasText: "Recent" }).first();
    await expect(recent).toBeVisible();
    const remove = recent.getByRole("button", { name: /^Remove / }).first();
    await remove.click();
    await expect(recent.getByRole("button", { name: /^Remove / })).toHaveCount(0);
    await page.getByRole("searchbox").fill("tunde");
    await page.waitForTimeout(500);
    await page.getByRole("listitem").first().click();
    await openSearch(page);
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.locator("section", { hasText: "Recent" })).toHaveCount(0);
  });

  test("no results and keyboard simulation", async ({ page }) => {
    await openSearch(page);
    await page.getByRole("searchbox").fill("zzzzzz");
    await page.waitForTimeout(500);
    await expect(page.getByText(/No results for/)).toBeVisible();
    await expect(page.getByText("Try a different name or community.")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 500 });
    await page.getByRole("searchbox").fill("tunde");
    await page.waitForTimeout(500);
    const list = page.getByRole("region", { name: "Search results" });
    const box = await list.boundingBox();
    expect(box!.height).toBeGreaterThan(100);
    await expect(page.getByRole("listitem").first()).toBeVisible();
  });
});

test.describe("desktop search 1280x800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("ctrl k opens focused, escape closes, centered column", async ({ page }) => {
    await openSearch(page, "/home");
    await page.keyboard.press("Control+k");
    await expect(page).toHaveURL(/\/search/);
    await expect(page.getByRole("searchbox")).toBeFocused();
    const column = await page.locator("header > div").first().boundingBox();
    expect(column!.width).toBeLessThanOrEqual(640);
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/home/);
  });

  test("arrow keys and enter open result", async ({ page }) => {
    await openSearch(page, "/search?q=tunde");
    await page.getByRole("searchbox").fill("tunde");
    await page.waitForTimeout(500);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/(u|dm)\//);
  });
});