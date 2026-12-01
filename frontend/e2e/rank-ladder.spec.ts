import { test, expect, type Page } from "@playwright/test";

const RANK = "/profile/rank";

async function auth(page: Page) {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
}

function rows(page: Page) {
  return page.locator('[data-testid="ladder-row"]');
}

test.describe("rank ladder — Pioneer (default)", () => {
  test.beforeEach(async ({ page }) => {
    await auth(page);
  });

  test("390x844: 13 rows, Infinity first, Nobis last, visible without click", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(RANK);
    await page.waitForLoadState("networkidle");
    const r = rows(page);
    await expect(r).toHaveCount(13);
    const names = await r.locator(".font-kaushan").evaluateAll((els) => els.map((e) => e.textContent?.trim()));
    expect(names[0]).toBe("Infinity");
    expect(names[names.length - 1]).toBe("Nobis");
    await expect(page.locator('[data-testid="ladder"]')).toBeVisible();
  });

  test("states: 1 current (Pioneer), 4 achieved, 8 locked; next Sentinel 463 XP", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(RANK);
    await page.waitForLoadState("networkidle");
    await expect(page.locator('[data-state="current"]')).toHaveCount(1);
    await expect(page.locator('[data-state="current"]')).toContainText("Pioneer");
    await expect(page.locator('[data-state="current"]')).toContainText("You are here");
    const achieved = page.locator('[data-state="achieved"]');
    await expect(achieved).toHaveCount(4);
    await expect(achieved.first()).toContainText("Reached");
    await expect(page.locator('[data-state="locked"]')).toHaveCount(7);
    const next = page.locator('[data-state="next"]');
    await expect(next).toContainText("Sentinel");
    await expect(next).toContainText("Next");
    await expect(next).toContainText("463 XP to go");
  });

  test("thresholds formatted; Start for Nobis; 50,000 for Infinity", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(RANK);
    await page.waitForLoadState("networkidle");
    const body = await page.locator("body").innerText();
    expect(body).toContain("1,400");
    expect(body).toContain("50,000");
    expect(body).toContain("Start");
    expect(body).toContain("463 XP to Sentinel");
  });

  test("row expand/collapse with keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(RANK);
    await page.waitForLoadState("networkidle");
    const locked = page.locator('[data-state="locked"] button').first();
    await locked.focus();
    await page.keyboard.press("Enter");
    await expect(locked).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator('[data-state="locked"]').first()).toContainText("XP needed");
    await page.keyboard.press("Enter");
    await expect(locked).toHaveAttribute("aria-expanded", "false");
  });

  test("jump to my rank scrolls current row into view", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(RANK);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Jump to my rank" }).click();
    await page.waitForTimeout(600);
    const box = await page.locator('[data-state="current"]').boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeLessThan(844);
  });

  test("no horizontal overflow at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(RANK);
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });

  test("rank names use Kaushan, no uppercase transform", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(RANK);
    await page.waitForLoadState("networkidle");
    const info = await page.locator('[data-testid="ladder-row"] .font-kaushan').first().evaluate((el) => {
      const cs = getComputedStyle(el);
      return { ff: cs.fontFamily, tt: cs.textTransform };
    });
    expect(info.ff).toMatch(/Kaushan/i);
    expect(info.tt).toBe("none");
    expect(await page.evaluate(() => document.fonts.status)).toBe("loaded");
  });

  test("1280x800: 13 rows, 1 current, 4 achieved, 7 locked, single centered column", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(RANK);
    await page.waitForLoadState("networkidle");
    await expect(rows(page)).toHaveCount(13);
    await expect(page.locator('[data-state="current"]')).toHaveCount(1);
    await expect(page.locator('[data-state="achieved"]')).toHaveCount(4);
    await expect(page.locator('[data-state="locked"]')).toHaveCount(7);
    const box = await page.locator('[data-testid="ladder"]').boundingBox();
    expect(box!.width).toBeLessThanOrEqual(640);
  });

  test("no scoring UI and no removed-endpoint requests", async ({ page }) => {
    const calls: string[] = [];
    page.on("request", (r) => calls.push(r.url()));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(RANK);
    await page.waitForLoadState("networkidle");
    const body = (await page.locator("body").innerText()).toLowerCase();
    for (const t of ["ways to earn", "recent activity", "progression history", "+1", "xp today", "daily cap", "streak"]) {
      expect(body).not.toContain(t);
    }
    expect(calls.some((u) => /\/me\/rank\/(activity|requirements|history)/.test(u))).toBe(false);
  });

  test("screenshots top + full ladder (390 & 1280)", async ({ page }) => {
    for (const w of [390, 1280]) {
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 800 });
      await page.goto(RANK);
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `test-results/rank-pioneer-${w}-top.png` });
      await page.locator('[data-testid="ladder"]').screenshot({ path: `test-results/rank-pioneer-${w}-ladder.png` });
    }
  });
});

test.describe("rank ladder — Nobis new user", () => {
  test("only current achieved, Start label, no achieved rows", async ({ page }) => {
    await auth(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${RANK}?demo=nobis`);
    await page.waitForLoadState("networkidle");
    await expect(rows(page)).toHaveCount(13);
    await expect(page.locator('[data-state="achieved"]')).toHaveCount(0);
    await expect(page.locator('[data-state="current"]')).toHaveCount(1);
    await expect(page.locator('[data-state="current"]')).toContainText("Nobis");
    const body = await page.locator("body").innerText();
    expect(body).toContain("Start");
    await page.screenshot({ path: "test-results/rank-nobis-390-top.png" });
    await page.locator('[data-testid="ladder"]').screenshot({ path: "test-results/rank-nobis-390-ladder.png" });
  });
});

test.describe("rank ladder — Infinity user", () => {
  test("all achieved, no next, hero reached the top", async ({ page }) => {
    await auth(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${RANK}?demo=infinity`);
    await page.waitForLoadState("networkidle");
    await expect(rows(page)).toHaveCount(13);
    await expect(page.locator('[data-state="achieved"]')).toHaveCount(12);
    await expect(page.locator('[data-state="current"]')).toHaveCount(1);
    await expect(page.locator('[data-state="next"]')).toHaveCount(0);
    await expect(page.locator('[data-state="locked"]')).toHaveCount(0);
    await expect(page.locator("body")).toContainText("You reached the top");
    await page.screenshot({ path: "test-results/rank-infinity-390-top.png" });
    await page.locator('[data-testid="ladder"]').screenshot({ path: "test-results/rank-infinity-390-ladder.png" });
  });
});