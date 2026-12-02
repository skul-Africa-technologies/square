import { expect, test, type Page } from "@playwright/test";

async function auth(page: Page) {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
}
const picker = (page: Page) => page.getByTestId("reaction-picker");

test("own chip removal decrements and never renders raw errors", async ({ page }) => {
  await auth(page);
  await page.goto("/c/web3-club/general");
  const reply = page.getByTestId("message-row").filter({ hasText: "I'll be there" });
  await reply.getByRole("button", { name: "🔥 4 reactions, you reacted" }).click();
  await expect(reply.getByRole("button", { name: "🔥 3 reactions" })).toBeVisible();
  const text = await page.locator("body").innerText();
  expect(text).not.toContain("too_small");
  expect(text).not.toContain("origin");
  expect(text).not.toContain("[ {");
});

test("same emoji in the picker removes my reaction", async ({ page }) => {
  await auth(page);
  await page.goto("/c/web3-club/general");
  const row = page.getByTestId("message-row").first();
  await row.getByRole("button", { name: "Add reaction" }).click();
  await picker(page).getByRole("button", { name: "🔥 Quick reaction" }).click();
  await expect(row.getByRole("button", { name: "🔥 1 reaction, you reacted" })).toBeVisible();
  await row.getByRole("button", { name: "Add reaction" }).click();
  await picker(page).getByRole("button", { name: "🔥 Quick reaction" }).click();
  await expect(row.getByRole("button", { name: /🔥/ })).toHaveCount(0);
});