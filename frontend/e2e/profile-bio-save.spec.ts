import { expect, test } from "@playwright/test";

test("editing a bio exposes the save action on desktop and mobile", async ({ page }) => {
  let user = {
    id: "u1",
    username: "amaka-eze",
    displayName: "Amaka Eze",
    bio: "Building campus products.",
    verifiedStudent: false,
    joinedAt: "2024-01-01T00:00:00.000Z",
  };
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname === "/api/me" && request.method() === "PATCH") {
      user = { ...user, ...request.postDataJSON() };
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(pathname === "/api/me" ? user : {}),
    });
  });
  await page.context().addCookies([
    { name: "sq_session", value: "u1", url: "http://localhost:3100" },
  ]);

  const saveButtonVisible: boolean[] = [];
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/settings/profile", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("textbox", { name: "Display name" })).toHaveValue("Amaka Eze");
    const bio = page.getByRole("textbox", { name: /Bio/ });
    await expect(bio).toBeVisible();
    await bio.fill(`Bio saved from ${viewport.width}px`);
    const saveButton = page.getByRole("button", { name: "Save changes" });
    await expect(saveButton).toBeVisible();
    await page.screenshot({
      path: `/tmp/square-bio-${process.env.BIO_SCREENSHOT_PHASE || "after"}-${viewport.width}.png`,
    });
    saveButtonVisible.push(await saveButton.isVisible());
    await saveButton.click();
    await expect(saveButton).toHaveCount(0);
  }

  expect(saveButtonVisible).toEqual([true, true]);
});
