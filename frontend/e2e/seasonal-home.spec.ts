import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const screenshotDirectory = process.env.SEASONAL_SCREENSHOT_DIR;
const viewports = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];
const periods = [
  { name: "morning", hour: 5, expected: /Good morning,/ },
  { name: "afternoon", hour: 12, expected: /Good afternoon,/ },
  { name: "evening", hour: 17, expected: /Good evening,/ },
  { name: "night", hour: 21, expected: /Good night,/ },
];

async function setHeroUsername(page: Page, username: string) {
  await page.getByTestId("seasonal-hero-username").locator(".rank-username").evaluate(
    (element, value) => { element.textContent = value; },
    username,
  );
}

async function saveScreenshot(page: Page, name: string, testInfo: TestInfo) {
  if (!screenshotDirectory) {
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
    return;
  }
  mkdirSync(screenshotDirectory, { recursive: true });
  await page.screenshot({ path: join(screenshotDirectory, `${name}.png`) });
}

test("seasonal Home greeting uses the single seasonal strip logo", async ({ page }, testInfo) => {
  await page.clock.install({ time: new Date(2026, 10, 30, 12) });
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    const session = await page.request.post("/api/session", { data: { userId: "u1" } });
    expect(session.ok()).toBeTruthy();
    await page.goto("/home");
    await expect(page.getByTestId("seasonal-hero")).toHaveCount(0);
    await expect(page.locator(".strip-home-logo:visible svg")).toHaveCount(0);
    await saveScreenshot(page, `home-before-${viewport.width}x${viewport.height}`, testInfo);

    await page.clock.setFixedTime(new Date(2026, 11, 1, 5));
    await page.reload();
    await expect(page.getByTestId("seasonal-hero")).toBeVisible();
    const stripLogo = page.locator(".strip-home-logo:visible");
    await expect(stripLogo.locator("img")).toHaveCount(1);
    await expect(stripLogo.locator("img")).toHaveAttribute("src", /christmas/);
    await expect(stripLogo.locator("svg")).toHaveCount(0);
    await setHeroUsername(page, "abcdefghijklmnopqrstuvwxy");
    const username = page.getByTestId("seasonal-hero-username").locator(".rank-username");
    await expect(username).toHaveCSS("text-overflow", "ellipsis");
    if (viewport.width < 768) {
      expect(await username.evaluate((element) => element.scrollWidth > element.clientWidth)).toBeTruthy();
    }
    await saveScreenshot(page, `home-after-${viewport.width}x${viewport.height}`, testInfo);
    await setHeroUsername(page, "kai");
    await expect(page.getByTestId("seasonal-hero-username")).toContainText("kai");
    await page.clock.setFixedTime(new Date(2026, 11, 25, 5));
    await page.reload();
    await expect(page.getByTestId("seasonal-hero")).toBeVisible();
    await expect(page.getByText("Merry Christmas!")).toBeVisible();

    for (const period of periods) {
      await page.clock.setFixedTime(new Date(2026, 11, 25, period.hour));
      await page.reload();
      await expect(page.getByTestId("seasonal-hero")).toBeVisible();
      await expect(page.getByTestId("seasonal-greeting")).toHaveText(period.expected);
      await setHeroUsername(page, "abcdefghijklmnopqrstuvwxy");
      await saveScreenshot(page, `home-${period.name}-long-${viewport.width}x${viewport.height}`, testInfo);
    }

    await page.clock.setFixedTime(new Date(2026, 11, 25, 5));
    await page.reload();
    await expect(page.getByTestId("seasonal-hero")).toBeVisible();
    await setHeroUsername(page, "kai");
    await saveScreenshot(page, `home-morning-short-${viewport.width}x${viewport.height}`, testInfo);
  }
});
