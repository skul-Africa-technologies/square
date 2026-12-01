import { expect, test, type Page } from "@playwright/test";

async function auth(page: Page) {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
}

/** Start a rAF logger in the page; returns a stop function that resolves frames. */
async function startLogger(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: unknown[] };
    w.__frames = [];
    const shell = () => {
      const el = document.querySelector(".strip-fixed, .mobile-sheet, .left-panel-fixed") as HTMLElement | null;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    };
    const tick = () => {
      const screens = document.querySelectorAll("[data-route-screen]").length;
      const fade = document.querySelector(".pt-fade") as HTMLElement | null;
      w.__frames.push({
        url: location.pathname,
        screens,
        transform: fade ? getComputedStyle(fade).transform : "none",
        shell: shell(),
      });
      if ((w as unknown as { __recording: boolean }).__recording) requestAnimationFrame(tick);
    };
    (w as unknown as { __recording: boolean }).__recording = true;
    requestAnimationFrame(tick);
  });
}

async function stopLogger(page: Page) {
  return page.evaluate(async () => {
    const w = window as unknown as { __recording: boolean; __frames: { url: string; screens: number; transform: string; shell: number[] | null }[] };
    w.__recording = false;
    await new Promise((r) => setTimeout(r, 250));
    return w.__frames;
  });
}

async function expectClean(frames: { url: string; screens: number; transform: string; shell: number[] | null }[], origin: string, dest: string) {
  expect(frames.length).toBeGreaterThan(0);
  for (const f of frames) {
    expect(f.screens).toBeLessThanOrEqual(1);
    expect([origin, dest]).toContain(f.url);
    expect(f.transform).toBe("none");
  }
  // Room screens intentionally slide the strip out; skip shell check there.
  if (origin.startsWith("/dm/") || dest.startsWith("/dm/")) return;
  const shells = frames.map((f) => f.shell).filter(Boolean) as number[][];
  for (const s of shells) expect(s).toEqual(shells[0]);
}

test.describe("mobile fade", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Home -> Messages -> DM -> back has one screen, no transform, stable shell", async ({ page }) => {
    await auth(page);
    await page.goto("/home");
    await page.waitForTimeout(300);
    await startLogger(page);
    await page.getByRole("button", { name: "Messages" }).first().click();
    await expect(page).toHaveURL(/\/messages$/);
    let frames = await stopLogger(page);
    await expectClean(frames, "/home", "/messages");

    await startLogger(page);
    await page.locator("a[href='/dm/dm1']").first().click();
    await expect(page).toHaveURL(/\/dm\/dm1$/);
    frames = await stopLogger(page);
    await expectClean(frames, "/messages", "/dm/dm1");

    await startLogger(page);
    await page.getByRole("button", { name: /back/i }).first().click();
    await expect(page).toHaveURL(/\/messages$/);
    frames = await stopLogger(page);
    await expectClean(frames, "/dm/dm1", "/messages");
  });

  test("cumulative layout shift stays under 0.01", async ({ page }) => {
    await auth(page);
    await page.goto("/home");
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!(entry as PerformanceEntry & { hadRecentInput?: boolean }).hadRecentInput) w.__cls += (entry as PerformanceEntry & { value: number }).value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.getByRole("button", { name: "Messages" }).first().click();
    await expect(page).toHaveURL(/\/messages$/);
    await page.locator("a[href='/dm/dm1']").first().click();
    await expect(page).toHaveURL(/\/dm\//);
    await page.getByRole("button", { name: /back/i }).first().click();
    await expect(page).toHaveURL(/\/messages$/);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect(cls).toBeLessThan(0.01);
  });

  test("flag off is instant", async ({ page }) => {
    await page.addInitScript(() => { (window as unknown as { __SQ_PAGE_TRANSITIONS?: boolean }).__SQ_PAGE_TRANSITIONS = false; });
    await auth(page);
    await page.goto("/home");
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Messages" }).first().click();
    await expect(page).toHaveURL(/\/messages$/);
    expect(await page.locator(".pt-fade").count()).toBe(0);
  });

  test("reduced motion and flag off are instant", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await auth(page);
    await page.goto("/home");
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Messages" }).first().click();
    await expect(page).toHaveURL(/\/messages$/);
    expect(await page.locator(".pt-fade").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  });
});

test.describe("desktop fade", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("page change fades content only, shell stable", async ({ page }) => {
    await auth(page);
    await page.goto("/home");
    await page.waitForTimeout(300);
    await startLogger(page);
    await page.locator(".left-panel-fixed a[href='/explore']").first().click();
    await expect(page).toHaveURL(/\/explore$/);
    const frames = await stopLogger(page);
    await expectClean(frames, "/home", "/explore");
  });
});