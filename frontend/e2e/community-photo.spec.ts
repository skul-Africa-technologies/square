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

const solidPng = async (width: number, height: number, background: { r: number; g: number; b: number }) =>
  sharp({
    create: { width, height, channels: 3, background },
  }).png().toBuffer();

const transparentPng = async () =>
  sharp({
    create: {
      width: 512,
      height: 512,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  }).png().toBuffer();

const centerCropPng = async () =>
  sharp({
    create: {
      width: 1200,
      height: 600,
      channels: 3,
      background: { r: 20, g: 200, b: 40 },
    },
  })
    .composite([
    { input: await solidPng(300, 600, { r: 220, g: 20, b: 20 }), left: 0, top: 0 },
    { input: await solidPng(300, 600, { r: 20, g: 20, b: 220 }), left: 900, top: 0 },
    ])
    .png()
    .toBuffer();

async function openPhotoPreview(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  const createDialog = page.getByRole("dialog", { name: "Create a community" });
  if (!(await createDialog.count())) {
    await page.locator('[aria-label="Create a community"]').click();
  }
  await page.locator('input[type="file"]:visible').first().setInputFiles(file);
  await expect(page.getByRole("heading", { name: "How it will look" })).toBeVisible();
}

async function oversizedPng() {
  return sharp(randomBytes(2048 * 1024 * 3), {
    raw: { width: 2048, height: 1024, channels: 3 },
  }).png({ compressionLevel: 0 }).toBuffer();
}

test("square, wide, tall, and transparent images can be selected", async ({ page }) => {
  const images = [
    { name: "square.png", mimeType: "image/png", buffer: await basePng(512, 512) },
    { name: "wide.png", mimeType: "image/png", buffer: await basePng(1200, 600) },
    { name: "tall.png", mimeType: "image/png", buffer: await basePng(600, 1200) },
    { name: "transparent.png", mimeType: "image/png", buffer: await transparentPng() },
  ];
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    for (const file of images) {
      const photoPage = await page.context().newPage();
      await photoPage.setViewportSize(viewport);
      await photoPage.request.post("/api/session", { data: { userId: "nobis" } });
      await photoPage.goto("/home");
      await openPhotoPreview(photoPage, file);
      await expect(photoPage.getByRole("button", { name: "Use this photo" })).toBeEnabled();
      await expect(photoPage.getByText("Use an image at least 256px on its shortest side; 512px or more looks best.")).toBeVisible();
      await expect(photoPage.getByRole("dialog", { name: "Photo overview" }).locator('p[role="alert"]')).toHaveCount(0);
      await photoPage.keyboard.press("Escape");
      await expect(photoPage.getByRole("heading", { name: "Create a community" })).toBeVisible();
      await photoPage.close();
    }
  }
});

test("invalid photos fail their measured checks and never start an upload", async ({ page }) => {
  test.setTimeout(60_000);
  const uploadRequests: string[] = [];
  const invalidFiles = [
    { name: "too-small.png", mimeType: "image/png", buffer: await basePng(128, 128) },
    { name: "too-heavy.png", mimeType: "image/png", buffer: await oversizedPng() },
    { name: "wrong-type.jpg", mimeType: "image/jpeg", buffer: await basePng(512, 512) },
  ];

  for (const file of invalidFiles) {
    const photoPage = await page.context().newPage();
    await photoPage.setViewportSize({ width: 390, height: 844 });
    await photoPage.request.post("/api/session", { data: { userId: "nobis" } });
    await photoPage.goto("/home");
    photoPage.on("request", (request) => {
      if (/\/communities\/[^/]+\/(?:icon|media\/icon)/.test(request.url())) {
        uploadRequests.push(request.url());
      }
    });
    await openPhotoPreview(photoPage, file);
    await expect(photoPage.getByRole("button", { name: "Use this photo" })).toBeDisabled();
    await expect(photoPage.getByRole("dialog", { name: "Photo overview" }).locator('p[role="alert"]')).toBeVisible();
    if (file.name === "too-small.png") await expect(photoPage.getByText("128 x 128. The shortest side must be at least 256px.")).toBeVisible();
    if (file.name === "too-heavy.png") await expect(photoPage.getByText(/maximum is 5 MB/)).toBeVisible();
    if (file.name === "wrong-type.jpg") await expect(photoPage.getByText("This file isn't a supported image.")).toBeVisible();
    await photoPage.keyboard.press("Escape");
    await expect(photoPage.getByRole("heading", { name: "Create a community" })).toBeVisible();
    await photoPage.close();
  }

  expect(uploadRequests).toEqual([]);
});

test("the Photo Overview preview is a centered square crop", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.request.post("/api/session", { data: { userId: "nobis" } });
  await page.goto("/home");
  await openPhotoPreview(page, {
    name: "center-crop.png",
    mimeType: "image/png",
    buffer: await centerCropPng(),
  });

  const crop = await page.locator('[aria-label="How the photo will look"] img').first().evaluate(async (element) => {
    const image = new Image();
    image.src = (element as HTMLImageElement).src;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not inspect the photo crop.");
    context.drawImage(image, 0, 0);
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      left: Array.from(context.getImageData(8, 8, 1, 1).data),
      right: Array.from(context.getImageData(image.naturalWidth - 8, 8, 1, 1).data),
    };
  });
  expect(crop.width).toBe(crop.height);
  expect(crop.left[1]).toBeGreaterThan(150);
  expect(crop.right[1]).toBeGreaterThan(150);
  expect(crop.left[0]).toBeLessThan(80);
  expect(crop.right[2]).toBeLessThan(80);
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
  await expect(page.getByRole("heading", { name: "Photo overview" })).toBeVisible();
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
    await expect(page.getByRole("listbox", { name: "Join policy" })).toHaveCSS("opacity", "1");
    await page.getByRole("option", { name: "Request to join" }).click();
    await expect(joinPolicy).toContainText("Request to join");
    await page.getByRole("button", { name: "Back" }).click();
  }
});

test("community settings stay above the mobile shell and guard unsaved changes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.request.post("/api/session", { data: { userId: "nobis" } });
  await page.goto("/settings/communities");
  await page.getByRole("button", { name: "Manage" }).first().click();

  const settingsDialog = page.getByRole("dialog", { name: "Community settings" });
  await expect(settingsDialog).toBeVisible();
  await expect(page.locator(".mobile-shell")).toHaveJSProperty("inert", true);
  await expect(page.locator(".mobile-strip")).toBeHidden();
  await expect(page.getByTestId("mobile-user-bar")).toBeHidden();

  const saveButton = page.getByRole("button", { name: "Save changes" });
  await expect(saveButton).toBeVisible();
  await expect(saveButton).toBeDisabled();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Updated community");
  await settingsDialog.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();

  const visibilityToggle = page.getByRole("switch", { name: "Public community" });
  const originalToggleState = await visibilityToggle.getAttribute("aria-checked");
  await visibilityToggle.focus();
  await page.keyboard.press("Space");
  await expect(visibilityToggle).toHaveAttribute("aria-checked", originalToggleState === "true" ? "false" : "true");
  const joinPolicy = page.getByRole("button", { name: "Join policy" });
  await joinPolicy.click();
  await expect(page.getByRole("listbox", { name: "Join policy" })).toHaveCSS("opacity", "1");
  await page.getByRole("option", { name: "Request to join" }).click();
  await expect(joinPolicy).toContainText("Request to join");

  const description = page.locator('textarea[maxlength="300"]');
  const initialHeight = await description.evaluate((element) => element.getBoundingClientRect().height);
  await description.fill("First line\nSecond line\nThird line\nFourth line");
  const expandedHeight = await description.evaluate((element) => element.getBoundingClientRect().height);
  expect(expandedHeight).toBeGreaterThan(initialHeight);

  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();

  await page.getByRole("button", { name: "Change photo" }).click();
  await page.locator('input[aria-label="Choose community photo"]').setInputFiles({
    name: "keyboard-preview.png",
    mimeType: "image/png",
    buffer: await basePng(512, 512),
  });
  await expect(page.getByRole("heading", { name: "Photo overview" })).toBeVisible();
  const photoAction = page.getByRole("button", { name: "Use this photo" });
  await expect(photoAction).toBeVisible();
  const box = await photoAction.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  await expect(page.locator(".mobile-strip")).toBeHidden();
  await expect(page.getByTestId("mobile-user-bar")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(settingsDialog).toBeVisible();
});

test("the last mobile Home card scrolls above the floating user bar", async ({ page }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 412, height: 915 }]) {
    await page.setViewportSize(viewport);
    await page.request.post("/api/session", { data: { userId: "nobis" } });
    await page.goto("/home");

    const newFromSchool = page.locator('section[aria-labelledby="home-new-school"]');
    const userBar = page.getByTestId("mobile-user-bar");
    await expect(newFromSchool).toBeVisible();
    await expect(userBar).toBeVisible();
    await newFromSchool.evaluate((element) => element.scrollIntoView({ block: "end" }));

    const cardBounds = await newFromSchool.boundingBox();
    const barBounds = await userBar.boundingBox();
    expect(cardBounds).not.toBeNull();
    expect(barBounds).not.toBeNull();
    expect(cardBounds!.y + cardBounds!.height).toBeLessThanOrEqual(barBounds!.y + 1);
  }
});
