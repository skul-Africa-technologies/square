import { expect, test } from "@playwright/test";

test("avatar picker tiles and preview load images", async ({ page }) => {
  const failed: string[] = [];
  page.on("response", (res) => {
    const avatarPath = "/" + "avatars/";
    if (res.url().includes(avatarPath) && res.status() === 404) failed.push(res.url());
  });

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const user = {
      id: "u1",
      username: "amaka-eze",
      displayName: "Amaka Eze",
      rank: "nobis",
      avatar: { id: "new/01_Crimson_Rogue" },
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(pathname === "/api/me" ? user : {}),
    });
  });
  await page.context().addCookies([
    { name: "sq_session", value: "u1", url: "http://localhost:3100" },
  ]);

  await page.goto("/settings/avatar", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);

  expect(failed).toEqual([]);

  const imgs = page.locator("dialog img");
  const count = await imgs.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < Math.min(count, 8); i++) {
    const nw = await imgs.nth(i).evaluate((el: HTMLImageElement) => el.naturalWidth);
    expect(nw).toBeGreaterThan(0);
  }
});

test("chat and member list avatars load images", async ({ page }) => {
  const failed: string[] = [];
  page.on("response", (res) => {
    const avatarPath = "/" + "avatars/";
    if (res.url().includes(avatarPath) && res.status() === 404) failed.push(res.url());
  });
  await page.route("**/api/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.goto("/home", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  expect(failed).toEqual([]);
});