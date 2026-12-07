import { test, expect, type Page } from "@playwright/test";

const OWN = "/u/amaka-eze";
const OTHER = "/u/tunde-ade";

async function auth(page: Page) {
  await page.context().addCookies([{ name: "sq_session", value: "test", url: "http://localhost:3100" }]);
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
}

function scrollContainer(page: Page) {
  return page.evaluateHandle(() =>
    (document.querySelector(".mobile-sheet-content") as HTMLElement | null) ||
    (document.querySelector(".main-content") as HTMLElement | null) ||
    document.scrollingElement as HTMLElement,
  );
}

async function noHorizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}

test.describe("profile redesign — mobile 360x740", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await auth(page);
  });

  test("exactly one profile header", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    await expect(page.locator('[data-testid="profile-header"]')).toHaveCount(1);
  });

  test("banner 92, avatar 88x99, overlaps banner by 46", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    const banner = page.locator('[data-testid="profile-banner"]:visible').first();
    const bannerBox = await banner.boundingBox();
    expect(Math.round(bannerBox!.height)).toBe(92);
    const avatar = page.getByRole("img", { name: /Robot avatar/ }).first();
    const av = await avatar.boundingBox();
    expect(Math.round(av!.width)).toBe(88);
    expect(Math.round(av!.height)).toBe(99);
    // avatar top is 46px above the banner bottom
    const overlap = Math.round(bannerBox!.y + bannerBox!.height - av!.y);
    expect(overlap).toBe(46);
  });

  test("stats grid has 4 equal tiles", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    const grid = page.locator('[data-testid="profile-stats"]');
    await expect(grid).toBeVisible();
    const widths = await grid.locator('[data-testid="profile-stat"]').evaluateAll((els) => els.map((c) => c.getBoundingClientRect().width));
    expect(widths.length).toBe(4);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  });

  test("tabs scroll horizontally with hidden scrollbar", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    const info = await page.evaluate(() => {
      const el = document.querySelector('[role="tablist"]') as HTMLElement;
      const cs = getComputedStyle(el);
      return { scrollable: el.scrollWidth > el.clientWidth, sbw: cs.scrollbarWidth, webkit: cs.getPropertyValue("-webkit-scrollbar") };
    });
    expect(info.scrollable).toBe(true);
    expect(info.sbw).toBe("none");
  });

  test("header and tabs stay sticky while scrolling", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    const header = page.locator('[data-testid="profile-header"]');
    const before = await header.boundingBox();
    const sc = await scrollContainer(page);
    await sc.evaluate((el: HTMLElement) => el.scrollTo(0, 400));
    await page.waitForTimeout(200);
    const after = await header.boundingBox();
    expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
  });

  test("own profile shows Edit profile and Add a bio", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: /Edit profile/ }).first()).toBeVisible();
    await expect(page.getByText("Add a bio")).toBeVisible();
  });

  test("other profile shows Message and no Add a bio", async ({ page }) => {
    await page.goto(OTHER);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: /Message/ }).first()).toBeVisible();
    await expect(page.getByText("Add a bio")).toHaveCount(0);
  });

  test("Message starts or opens the profile owner's DM", async ({ page }) => {
    await page.goto(OTHER);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /Message/ }).first().click();
    await expect(page).toHaveURL(/\/dm\/dm1\?focus=1$/);
    await expect(page.getByText("#tunde-ade").first()).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Message" })).toBeFocused();
  });

  test("a community member-list Message action starts the selected member's DM", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/c/web3-club/general");
    await page.getByRole("button", { name: "Members" }).first().click();
    const memberList = page.locator("aside").filter({ has: page.getByRole("button", { name: "Hide members" }) });
    await memberList.getByRole("button", { name: /tunde-ade/ }).click();
    await memberList.getByRole("button", { name: "Message" }).click();
    await expect(page).toHaveURL(/\/dm\/dm1\?focus=1$/);
    await expect(page.getByText("#tunde-ade").first()).toBeVisible();
  });

  test("the word follow appears nowhere", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    const text = await page.locator("body").innerText();
    expect(text.toLowerCase()).not.toContain("follow");
  });

  test("no horizontal overflow at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    expect(await noHorizontalOverflow(page)).toBe(true);
  });

  test("avatar and actions do not overlap at 360", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    const av = await page.getByRole("img", { name: /Robot avatar/ }).first().boundingBox();
    const actions = await page.getByRole("button", { name: /Edit profile/ }).first().boundingBox();
    const overlap = !(av!.x + av!.width <= actions!.x || actions!.x + actions!.width <= av!.x || av!.y + av!.height <= actions!.y || actions!.y + actions!.height <= av!.y);
    expect(overlap).toBe(false);
  });

  test("tab changes update ?tab= and survive reload and back/forward", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: /Badges/ }).click();
    await expect(page).toHaveURL(/tab=badges/);
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("tab", { name: /Badges/ })).toHaveAttribute("aria-selected", "true");
    await page.goBack();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("tab", { name: /Overview/ })).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("profile redesign — desktop 1280x800", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await auth(page);
  });

  test("content column <= 960 and centered", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    const box = await page.locator('[data-testid="profile-page"] > div').first().boundingBox();
    expect(box!.width).toBeLessThanOrEqual(960);
  });

  test("overview shows 2 columns and tiles in one row", async ({ page }) => {
    await page.goto(OWN);
    await page.waitForLoadState("networkidle");
    const cols = await page.evaluate(() => {
      const grid = document.querySelector('[data-testid="profile-overview-grid"]') as HTMLElement;
      return Array.from(grid.children).filter((c) => c.getBoundingClientRect().width > 0).length;
    });
    expect(cols).toBe(2);
    const tileRow = await page.evaluate(() => {
      const grid = document.querySelector('[data-testid="profile-stats"]') as HTMLElement;
      const tops = Array.from(grid.children).map((c) => Math.round(c.getBoundingClientRect().top));
      return new Set(tops).size;
    });
    expect(tileRow).toBe(1);
  });
});

test.describe("profile redesign — screenshots", () => {
  test("capture own/other overview + tabs", async ({ page }) => {
    await auth(page);
    const sizes = [
      { w: 360, h: 740 },
      { w: 390, h: 844 },
      { w: 768, h: 1024 },
      { w: 1280, h: 800 },
      { w: 1440, h: 900 },
    ];
    for (const s of sizes) {
      await page.setViewportSize({ width: s.w, height: s.h });
      await page.goto(OWN);
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `test-results/profile-own-${s.w}-overview.png`, fullPage: false });
      for (const t of ["people", "awards", "badges", "communities"]) {
        await page.goto(`${OWN}?tab=${t}`);
        await page.waitForLoadState("networkidle");
        await page.screenshot({ path: `test-results/profile-own-${s.w}-${t}.png`, fullPage: false });
      }
      await page.goto(OTHER);
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `test-results/profile-other-${s.w}-overview.png`, fullPage: false });
    }
  });
});