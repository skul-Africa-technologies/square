import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const screenshotDirectory = process.env.PEOPLE_CARD_SCREENSHOT_DIR;
const viewports = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 1280, height: 800 },
];

async function openHome(page: Page, viewport: (typeof viewports)[number]) {
  await page.setViewportSize(viewport);
  const session = await page.request.post("/api/session", { data: { userId: "u1" } });
  expect(session.ok()).toBeTruthy();
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: "People you may know" })).toBeVisible();
}

test("people cards fit their text at mobile widths and remain unchanged on desktop", async ({ page }, testInfo) => {
  if (screenshotDirectory) mkdirSync(screenshotDirectory, { recursive: true });

  for (const viewport of viewports) {
    await openHome(page, viewport);
    const screenshotPath = screenshotDirectory
      ? join(screenshotDirectory, `home-people-${viewport.width}x${viewport.height}.png`)
      : testInfo.outputPath(`home-people-${viewport.width}x${viewport.height}.png`);

    if (viewport.width >= 768) {
      await page.screenshot({ path: screenshotPath });
      continue;
    }

    const cards = page.locator(".person-card");
    await expect(cards.first()).toBeVisible();
    await cards.nth(0).locator(".username .rank-username").evaluate((element) => {
      element.textContent = "#abcdefghijklmnopqrstuvwxy";
    });
    await cards.nth(0).locator(".school").evaluate((element) => {
      element.textContent = "University of Lagos with an intentionally very long campus name";
    });
    await cards.nth(1).locator(".school").evaluate((element) => element.remove());
    await cards.nth(1).locator(".shared").evaluate((element) => element.remove());

    const cardMetrics = await cards.evaluateAll((elements) => {
      const rect = (element: Element) => element.getBoundingClientRect();
      const intersects = (a: DOMRect, b: DOMRect) =>
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

      return elements.map((card) => {
        const button = card.querySelector(".message-btn")!;
        const buttonRect = rect(button);
        const text = [...card.querySelectorAll(".username, .school, .shared, .chips")];
        const dismiss = card.querySelector(".dismiss")!;
        const avatar = card.querySelector(".avatar-wrap img, .avatar-wrap .avatar-initials") ?? card.querySelector(".avatar-wrap")!;
        return {
          height: rect(card).height,
          buttonOverlap: text.some((element) => intersects(rect(element), buttonRect)),
          clippedText: text
            .filter((element) => element.scrollWidth > element.clientWidth)
            .map((element) => ({
              selector: element.className,
              textOverflow: getComputedStyle(element).textOverflow,
              whiteSpace: getComputedStyle(element).whiteSpace,
              overflowX: getComputedStyle(element).overflowX,
            })),
          dismissOverlapsAvatar: intersects(rect(dismiss), rect(avatar)),
          dismissOverlapsText: text.some((element) => intersects(rect(dismiss), rect(element))),
          cardOverflow: card.scrollHeight > card.clientHeight,
        };
      });
    });

    await page.screenshot({ path: screenshotPath });
    expect(new Set(cardMetrics.map((card) => card.height)).size).toBe(1);
    expect(cardMetrics.every((card) => !card.buttonOverlap)).toBeTruthy();
    expect(cardMetrics.every((card) => !card.dismissOverlapsAvatar && !card.dismissOverlapsText), JSON.stringify(cardMetrics)).toBeTruthy();
    expect(cardMetrics.every((card) => !card.cardOverflow)).toBeTruthy();
    expect(cardMetrics.flatMap((card) => card.clippedText).every((text) =>
      text.textOverflow === "ellipsis" && text.whiteSpace === "nowrap" && text.overflowX === "hidden",
    )).toBeTruthy();
    const longUsername = cards.nth(0).locator(".username");
    const longSchool = cards.nth(0).locator(".school");
    await expect(longUsername).toHaveCSS("text-overflow", "ellipsis");
    await expect(longSchool).toHaveCSS("text-overflow", "ellipsis");
    await expect(longUsername.locator(".rank-username")).toHaveCSS("text-overflow", "ellipsis");
    expect(await longUsername.locator(".rank-username").evaluate((element) => element.scrollWidth > element.clientWidth)).toBeTruthy();
    expect(await longSchool.evaluate((element) => element.scrollWidth > element.clientWidth)).toBeTruthy();
    await expect(cards.nth(1).locator(".school")).toHaveCount(0);
    await expect(cards.nth(1).locator(".shared")).toHaveCount(0);
  }
});
