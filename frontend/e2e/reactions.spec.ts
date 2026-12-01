import { expect, test, type Page } from "@playwright/test";

async function auth(page: Page) {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
}

const picker = (page: Page) => page.getByTestId("reaction-picker");

test.describe("desktop reactions", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("channel: picker opens, closes on outside/Escape, focus returns, one at a time", async ({ page }) => {
    await auth(page);
    await page.goto("/c/web3-club/general");
    const rows = page.getByTestId("message-row");
    await expect(rows.first()).toBeVisible();
    const first = rows.first();
    const add1 = first.getByRole("button", { name: "Add reaction" });
    await add1.click();
    await expect(picker(page)).toBeVisible();
    // Opening click must not immediately close it.
    await expect(picker(page)).toBeVisible();
    // Only one picker even after opening another message's picker.
    const secondAdd = rows.nth(1).getByRole("button", { name: "Add reaction" });
    await secondAdd.click();
    await expect(page.getByTestId("reaction-picker")).toHaveCount(1);
    // Escape closes and returns focus to the second trigger.
    await page.keyboard.press("Escape");
    await expect(picker(page)).toBeHidden();
    await expect(secondAdd).toBeFocused();
    // Outside click closes.
    await add1.click();
    await expect(picker(page)).toBeVisible();
    await page.mouse.click(640, 200);
    await expect(picker(page)).toBeHidden();
  });

  test("channel: pick adds a chip (mine), tapping it removes", async ({ page }) => {
    await auth(page);
    await page.goto("/c/web3-club/general");
    const first = page.getByTestId("message-row").first();
    await first.getByRole("button", { name: "Add reaction" }).click();
    await picker(page).getByRole("button", { name: "🔥 Quick reaction" }).click();
    await expect(picker(page)).toBeHidden();
    const chip = first.getByRole("button", { name: "🔥 1 reaction, you reacted" });
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(first.getByRole("button", { name: /🔥/ })).toHaveCount(0);
  });

  test("moving my reaction decrements the old chip and increments the new one", async ({ page }) => {
    await auth(page);
    await page.goto("/c/web3-club/general");
    const reply = page.getByTestId("message-row").filter({ hasText: "I'll be there" });
    await expect(reply.getByRole("button", { name: "🔥 4 reactions, you reacted" })).toBeVisible();
    await reply.getByRole("button", { name: "Add reaction" }).click();
    await picker(page).getByRole("button", { name: "🎉 Quick reaction" }).click();
    await expect(picker(page)).toBeHidden();
    await expect(reply.getByRole("button", { name: "🔥 3 reactions" })).toBeVisible();
    await expect(reply.getByRole("button", { name: "🎉 1 reaction, you reacted" })).toBeVisible();
    await expect(reply.getByRole("button", { name: /🎉/ })).toHaveCount(1);
  });

  test("DM: picker works the same", async ({ page }) => {
    await auth(page);
    await page.goto("/dm/dm1");
    const first = page.getByTestId("message-row").first();
    const add = first.getByRole("button", { name: "Add reaction" });
    await expect(add).toBeVisible();
    await add.click();
    await expect(picker(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker(page)).toBeHidden();
  });

  test("scroll closes the desktop popover", async ({ page }) => {
    await auth(page);
    await page.goto("/c/web3-club/general");
    await page.getByTestId("message-row").first().getByRole("button", { name: "Add reaction" }).click();
    await expect(picker(page)).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
    await expect(picker(page)).toBeHidden();
  });
});

test.describe("mobile reactions", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("opens as a bottom sheet with scrim; back closes only the sheet", async ({ page }) => {
    await auth(page);
    await page.goto("/c/web3-club/general");
    const add = page.getByTestId("message-row").first().getByRole("button", { name: "Add reaction" });
    await add.click();
    const sheet = picker(page);
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS("position", "fixed");
    const height = await sheet.evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeCloseTo(844 * 0.6, 0);
    await expect(sheet).toHaveCSS("border-top-left-radius", "24px");
    const url = page.url();
    await page.goBack();
    await expect(sheet).toBeHidden();
    expect(page.url()).toBe(url);
  });

  test("screenshots: picker, chips, who-reacted (desktop + mobile)", async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/c/web3-club/general");
  const first = page.getByTestId("message-row").first();
  await first.getByRole("button", { name: "Add reaction" }).click();
  await expect(picker(page)).toBeVisible();
  await page.screenshot({ path: "test-results/reactions-picker-desktop.png" });
  await page.keyboard.press("Escape");
  await first.getByRole("button", { name: "Add reaction" }).click();
  await picker(page).getByRole("button", { name: "🔥 Quick reaction" }).click();
  await expect(first.getByRole("button", { name: "🔥 1 reaction, you reacted" })).toBeVisible();
  await first.getByTestId("reaction-row").screenshot({ path: "test-results/reactions-chips-mine.png" });
  await first.getByRole("button", { name: "🔥 1 reaction, you reacted" }).click({ button: "right" });
  await expect(page.getByRole("dialog", { name: /Who reacted with/ })).toBeVisible();
  await page.screenshot({ path: "test-results/reactions-who-reacted.png" });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/c/web3-club/general");
  await page.getByTestId("message-row").first().getByRole("button", { name: "Add reaction" }).click();
  await expect(picker(page)).toBeVisible();
  await page.screenshot({ path: "test-results/reactions-picker-mobile.png" });
  });

  test("scrim tap closes", async ({ page }) => {
    await auth(page);
    await page.goto("/dm/dm1");
    await page.getByTestId("message-row").first().getByRole("button", { name: "Add reaction" }).click();
    await expect(picker(page)).toBeVisible();
    await page.mouse.click(195, 100);
    await expect(picker(page)).toBeHidden();
  });
});