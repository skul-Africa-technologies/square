import { expect, test, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import sharp from "sharp";

const basePng = async (width: number, height: number) =>
  sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 80, g: 190, b: 20, alpha: 1 },
    },
  }).png().toBuffer();

async function openPhotoPreview(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  const createDialog = page.getByRole("dialog", { name: "Create a community" });
  if (!(await createDialog.count())) {
    await page.locator('[aria-label="Create a community"]').click();
  }
  await page.locator('input[type="file"]:visible').first().setInputFiles(file);
  await expect(page.getByRole("heading", { name: "How it will look" })).toBeVisible();
}

async function oversizedPng() {
  return sharp(randomBytes(1024 * 1024 * 3), {
    raw: { width: 1024, height: 1024, channels: 3 },
  }).png({ compressionLevel: 0 }).toBuffer();
}

test("a valid image shows all passing checks on desktop and mobile", async ({ page }) => {
  const png = await basePng(512, 512);
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    await page.request.post("/api/session", { data: { userId: "nobis" } });
    await page.goto("/home");
    await openPhotoPreview(page, { name: "square.png", mimeType: "image/png", buffer: png });
    const checks = page.locator('[aria-labelledby="community-photo-checks-title"] li');
    await expect(checks).toHaveCount(6);
    for (const check of await checks.all()) {
      await expect(check).toContainText("✓");
    }
    await expect(page.getByRole("button", { name: "Use this photo" })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Create a community" })).toBeVisible();
  }
});

test("invalid photos fail their measured checks and never start an upload", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.request.post("/api/session", { data: { userId: "nobis" } });
  await page.goto("/home");
  const uploadRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/communities\/[^/]+\/(?:icon|media\/icon)/.test(request.url())) {
      uploadRequests.push(request.url());
    }
  });
  const invalidFiles = [
    { name: "rectangle.png", mimeType: "image/png", buffer: await basePng(800, 600) },
    { name: "too-small.png", mimeType: "image/png", buffer: await basePng(128, 128) },
    { name: "too-heavy.png", mimeType: "image/png", buffer: await oversizedPng() },
    { name: "wrong-type.jpg", mimeType: "image/jpeg", buffer: await basePng(512, 512) },
  ];

  for (const file of invalidFiles) {
    await openPhotoPreview(page, file);
    await expect(page.getByRole("button", { name: "Use this photo" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Choose another photo" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Create a community" })).toBeVisible();
  }

  expect(uploadRequests).toEqual([]);
});

test("settings photo preview can be cancelled without uploading", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.request.post("/api/session", { data: { userId: "nobis" } });
  await page.goto("/settings/communities");
  await page.getByRole("button", { name: "Manage" }).first().click();
  await expect(page.getByRole("heading", { name: "Community settings" })).toBeVisible();

  const uploadRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/communities\/[^/]+\/(?:icon|media\/icon)/.test(request.url())) {
      uploadRequests.push(request.url());
    }
  });
  await page.locator('input[aria-label="Choose community photo"]').setInputFiles({
    name: "settings-preview.png",
    mimeType: "image/png",
    buffer: await basePng(512, 512),
  });
  await expect(page.getByRole("heading", { name: "How it will look" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use this photo" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Community settings" })).toBeVisible();
  expect(uploadRequests).toEqual([]);
});

test("community settings are reachable from desktop and mobile community headers", async ({ page }) => {
  await page.request.post("/api/session", { data: { userId: "nobis" } });

  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(viewport.width >= 768 ? "/c/web3-club/general" : "/c/web3-club");
    const settingsButton = viewport.width >= 768
      ? page.locator(".left-panel-fixed").getByRole("button", { name: "Community settings" })
      : page.getByRole("button", { name: "Community settings" });
    await expect(settingsButton).toBeVisible();
    await settingsButton.click();
    await expect(page.getByRole("heading", { name: "Community settings" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Community settings" })).toBeVisible();
    const joinPolicy = page.getByRole("button", { name: "Join policy" });
    await joinPolicy.click();
    await page.getByRole("option", { name: "Request to join" }).click();
    await expect(joinPolicy).toContainText("Request to join");
    await page.getByRole("button", { name: "Close settings" }).click();
  }
});
