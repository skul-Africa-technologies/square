import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  const response = await page.request.post("/api/session", { data: { userId: "u1" } });
  expect(response.ok()).toBeTruthy();
});

test("account menus close after selection on mobile and desktop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/home");

  const mobileUserBar = page.getByTestId("mobile-user-bar");
  await expect(mobileUserBar).toBeVisible();
  await mobileUserBar.getByRole("button").first().click();
  let menu = page.getByRole("menu", { name: "Account menu" });
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS("opacity", "1");
  const userBarBounds = await mobileUserBar.getByRole("button").first().boundingBox();
  const userMenuBounds = await menu.boundingBox();
  expect(userBarBounds).not.toBeNull();
  expect(userMenuBounds).not.toBeNull();
  expect(userMenuBounds!.y + userMenuBounds!.height).toBeLessThanOrEqual(836);
  expect(userMenuBounds!.y).toBeLessThan(userBarBounds!.y);
  const profile = menu.getByRole("menuitem", { name: "Profile" });
  await profile.hover();
  await profile.click();
  await expect(page).toHaveURL(/\/u\/amaka-eze$/);
  await expect(page.getByRole("menu", { name: "Account menu" })).toHaveCount(0);

  await page.goto("/home");
  await mobileUserBar.getByRole("button").first().click();
  menu = page.getByRole("menu", { name: "Account menu" });
  await expect(menu).toHaveCSS("opacity", "1");
  const settings = menu.getByRole("menuitem", { name: "Settings" });
  await settings.hover();
  await settings.click();
  await expect(page).toHaveURL(/\/settings(?:$|\/)/);
  await expect(page.getByRole("menu", { name: "Account menu" })).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/home");
  await page.getByRole("button", { name: "Presence" }).click();
  const desktopMenu = page.getByRole("menu", { name: "Account and presence menu" });
  await expect(desktopMenu).toBeVisible();
  await expect(desktopMenu).toHaveCSS("opacity", "1");
  const desktopSettings = desktopMenu.getByRole("menuitem", { name: "Settings" });
  await desktopSettings.hover();
  await desktopSettings.click();
  await expect(page).toHaveURL(/\/settings(?:$|\/)/);
  await expect(page.getByRole("menu", { name: "Account and presence menu" })).toHaveCount(0);
});

test("long selects use a mobile sheet and anchored desktop popover", async ({ page }) => {
  await page.goto("/explore");

  for (const viewport of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: "Create a community" }).last().click();
    const category = page.getByRole("button", { name: "Interest category" });
    await category.click();

    if (viewport.width < 768) {
      const sheet = page.getByRole("dialog", { name: "Interest category" });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole("listbox")).toBeVisible();
      await sheet.getByRole("option", { name: "AI" }).click();
      await expect(category).toContainText("AI");
    } else {
      const listbox = page.getByRole("listbox", { name: "Interest category" });
      await expect(listbox).toBeVisible();
      const bounds = await listbox.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
      await listbox.getByRole("option", { name: "AI" }).click();
      await expect(category).toContainText("AI");
    }

    await page.getByRole("button", { name: "Close" }).click();
  }
});

test("short settings selects preserve their submitted values", async ({ page }) => {
  await page.goto("/settings/appearance");
  const motion = page.getByRole("button", { name: "Reduce motion" });
  await motion.click();
  const listbox = page.getByRole("listbox", { name: "Reduce motion" });
  await expect(listbox).toBeVisible();
  await listbox.getByRole("option", { name: "On" }).click();
  await expect(motion).toContainText("On");
});

test("message and asset action menus close on Escape and stay inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/messages");
  const messageOptions = page.getByRole("button", { name: /^Options for / }).first();
  await expect(messageOptions).toBeVisible();
  await messageOptions.evaluate((element) => {
    Object.assign((element as HTMLElement).style, {
      position: "fixed",
      left: "auto",
      right: "8px",
      top: "auto",
      bottom: "8px",
    });
  });
  await messageOptions.click();
  const messageMenu = page.getByRole("menu", { name: /^Options for / }).first();
  await expect(messageMenu).toBeVisible();
  const messageBounds = await messageMenu.boundingBox();
  const triggerBounds = await messageOptions.boundingBox();
  expect(messageBounds).not.toBeNull();
  expect(triggerBounds).not.toBeNull();
  expect(messageBounds!.x).toBeGreaterThanOrEqual(8);
  expect(messageBounds!.x + messageBounds!.width).toBeLessThanOrEqual(1272);
  expect(messageBounds!.y).toBeGreaterThanOrEqual(8);
  expect(messageBounds!.y + messageBounds!.height).toBeLessThanOrEqual(792);
  expect(messageBounds!.y).toBeLessThan(triggerBounds!.y);
  expect(messageBounds!.x).toBeGreaterThanOrEqual(0);
  expect(messageBounds!.x + messageBounds!.width).toBeLessThanOrEqual(1280);
  await page.keyboard.press("Escape");
  await expect(messageMenu).toHaveCount(0);

  await page.goto("/c/design-lab/general");
  const assetOptions = page.getByRole("button", { name: "Asset options # announcements" });
  await expect(assetOptions).toBeVisible();
  await assetOptions.click();
  const assetMenu = page.getByRole("menu", { name: "Asset actions for # announcements" });
  await expect(assetMenu).toBeVisible();
  const assetBounds = await assetMenu.boundingBox();
  expect(assetBounds).not.toBeNull();
  expect(assetBounds!.x).toBeGreaterThanOrEqual(0);
  expect(assetBounds!.x + assetBounds!.width).toBeLessThanOrEqual(1280);
  await page.keyboard.press("Escape");
  await expect(assetMenu).toHaveCount(0);
});

test("mention autocomplete uses the shared portal and closes on route change", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dm/dm1");
  const composer = page.getByRole("combobox", { name: "Message" });
  await composer.fill("@");
  const mentions = page.getByRole("listbox", { name: "Mention members" });
  await expect(mentions).toBeVisible();
  await expect(mentions.getByRole("option").first()).toBeVisible();
  await page.goto("/home");
  await expect(page.getByRole("listbox", { name: "Mention members" })).toHaveCount(0);
});
