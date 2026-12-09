import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { getRank } from "@square/shared";

function rgb(hex: string) {
  const [red, green, blue] = hex.slice(1).match(/.{2}/g)!.map((part) => Number.parseInt(part, 16));
  return `rgb(${red}, ${green}, ${blue})`;
}

const screenshotDirectory = process.env.PEOPLE_CARD_SCREENSHOT_DIR;
const viewports = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
  { width: 1366, height: 728 },
];

async function openHome(page: Page, viewport: (typeof viewports)[number]) {
  await page.setViewportSize(viewport);
  const session = await page.request.post("/api/session", { data: { userId: "u1" } });
  expect(session.ok()).toBeTruthy();
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: "Connect with other creatives" })).toBeVisible();
  await expect(page.locator(".profile-tile").first()).toBeVisible();
}

test("Home uses compact rank-colored profile tiles with aligned gutters and accessible actions", async ({ page }, testInfo) => {
  if (screenshotDirectory) mkdirSync(screenshotDirectory, { recursive: true });

  for (const viewport of viewports) {
    await openHome(page, viewport);
    const mobile = viewport.width < 768;
    const people = page.locator(`section[aria-labelledby="${mobile ? "mob-people" : "h-people"}"]`);
    const tiles = people.locator(".profile-tile");
    const heading = people.getByRole("heading", { name: "Connect with other creatives" });
    const sectionSelector = `section[aria-labelledby="${mobile ? "mob-people" : "h-people"}"]`;
    const gutter = await page.evaluate(
      ({ headingSelector, sectionSelector, width }) => {
        const headingElement = document.querySelector(headingSelector);
        const tile = document.querySelector(`${sectionSelector} .profile-tile-row .profile-tile`);
        if (!headingElement || !tile) return null;
        return {
          headingLeft: headingElement.getBoundingClientRect().left,
          tileLeft: tile.getBoundingClientRect().left,
          avatarSize: tile.querySelector(".profile-tile-avatar")?.getBoundingClientRect().width ?? 0,
          viewportWidth: width,
        };
      },
      { headingSelector: mobile ? "#mob-people" : "#h-people", sectionSelector, width: viewport.width },
    );
    expect(gutter).not.toBeNull();
    expect(gutter!.tileLeft).toBeGreaterThanOrEqual(gutter!.headingLeft);
    expect(gutter!.tileLeft - gutter!.headingLeft).toBeLessThanOrEqual(2);
    expect(gutter!.avatarSize).toBe(64);
    expect(gutter!.viewportWidth).toBe(viewport.width);

    const rankData = await page.locator(".profile-tile-trigger").evaluateAll((buttons) =>
      buttons.map((button) => {
        const avatar = button.querySelector(".profile-tile-avatar") as HTMLElement;
        const username = button.querySelector(".rank-username") as HTMLElement;
        return {
          rank: username.dataset.rank ?? "",
          declaredColor: (button as HTMLElement).style.getPropertyValue("--profile-rank-color"),
          borderColor: getComputedStyle(avatar).borderColor,
        };
      }),
    );
    expect(new Set(rankData.map((item) => item.rank)).size).toBeGreaterThanOrEqual(5);
    for (const item of rankData) {
      expect(item.declaredColor).toBe(getRank(item.rank)?.color);
      expect(item.borderColor).toBe(rgb(getRank(item.rank)!.color));
    }

    const username = tiles.first().locator(".profile-tile-username");
    const rankUsername = username.locator(".rank-username");
    const originalUsername = await rankUsername.textContent();
    await rankUsername.evaluate((element) => {
      element.textContent = "#abcdefghijklmnopqrstuvwxyz";
    });
    await expect(username).toHaveCSS("text-overflow", "ellipsis");
    await expect(rankUsername).toHaveCSS("text-overflow", "ellipsis");
    expect(await rankUsername.evaluate((element) => element.scrollWidth > element.clientWidth)).toBeTruthy();
    await rankUsername.evaluate((element, value) => {
      element.textContent = value ?? "";
    }, originalUsername);

    const firstButton = tiles.first().getByRole("button");
    await firstButton.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: /profile actions/i });
    await expect(menu.getByRole("menuitem", { name: "Message" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Dismiss" })).toBeVisible();
    await page.keyboard.press("Escape");

    const avatarBoxBefore = await tiles.first().locator(".profile-tile-avatar").boundingBox();
    await page.waitForTimeout(300);
    const avatarBoxAfter = await tiles.first().locator(".profile-tile-avatar").boundingBox();
    expect(avatarBoxAfter?.width).toBe(avatarBoxBefore?.width);
    expect(avatarBoxAfter?.height).toBe(avatarBoxBefore?.height);

    const peoplePath = screenshotDirectory
      ? join(screenshotDirectory, `home-people-${viewport.width}x${viewport.height}.png`)
      : testInfo.outputPath(`home-people-${viewport.width}x${viewport.height}.png`);
    await people.evaluate((element) => element.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: peoplePath });

    const lowerRows = page.locator('section[aria-labelledby="home-birthdays"]');
    const birthdayTiles = lowerRows.locator(".profile-tile");
    const schoolTiles = page.locator('section[aria-labelledby="home-new-school"] .profile-tile');
    await expect(lowerRows).toBeVisible();
    await expect(birthdayTiles.first()).toBeVisible();
    await expect(schoolTiles.first()).toBeVisible();
    await lowerRows.evaluate((element) => element.scrollIntoView({ block: "start" }));
    const lowerPath = screenshotDirectory
      ? join(screenshotDirectory, `home-lower-${viewport.width}x${viewport.height}.png`)
      : testInfo.outputPath(`home-lower-${viewport.width}x${viewport.height}.png`);
    await page.screenshot({ path: lowerPath });

    if (viewport.width === 1366) {
      const tileCount = await tiles.count();
      const profileId = await tiles.first().getAttribute("data-profile-id");
      expect(profileId).not.toBeNull();
      await firstButton.click();
      await page.getByRole("menuitem", { name: "Dismiss" }).click();
      await expect.poll(() => page.evaluate(() => localStorage.getItem("square:dismissedPeople"))).toContain(profileId!);
      await expect(tiles.locator(`[data-profile-id="${profileId}"]`)).toHaveCount(0);
      await expect(tiles).toHaveCount(tileCount);
    }
  }
});
