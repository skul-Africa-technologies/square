import { expect, test } from "@playwright/test";

test("mobile message wraps at the container edge, long strings do not overflow, and avatars are real", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([
    { name: "sq_session", value: "u1", url: `http://${process.env.PLAYWRIGHT_HOST || "localhost"}:${process.env.PLAYWRIGHT_PORT || "3100"}` },
  ]);
  await page.goto("/c/design-lab/general", { waitUntil: "domcontentloaded" });
  const composer = page.getByPlaceholder("Message").first();
  await expect(composer).toBeVisible();
  const messages = [
    "Welcome guys @amaka-eze @tunde-ade today is the community link up",
    "This is one long line of text that should wrap naturally at the right edge of the message column.",
    `https://example.com/${"a".repeat(120)}`,
  ];
  for (const text of messages) {
    await composer.fill(text);
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByTestId("message-row").filter({ hasText: text.slice(0, 24) }).first()).toBeVisible();
  }

  const geometry = await page.evaluate((items) => {
    const rows = [...document.querySelectorAll('[data-testid="message-row"]')];
    return items.map((text) => {
      const row = rows.find((entry) => (entry.querySelector("p")?.textContent || "").includes(text.slice(0, 24)));
      if (!row) return null;
      const p = row.querySelector("p") as HTMLElement;
      const body = p.parentElement as HTMLElement;
      const rowBox = row.getBoundingClientRect();
      const pBox = p.getBoundingClientRect();
      const bodyBox = body.getBoundingClientRect();
      return {
        rowWidth: rowBox.width,
        rowRight: rowBox.right,
        pWidth: pBox.width,
        pRight: pBox.right,
        pScrollWidth: p.scrollWidth,
        pClientWidth: p.clientWidth,
        bodyWidth: bodyBox.width,
        bodyRight: bodyBox.right,
      };
    });
  }, messages);

  const [mentions, longLine, longWord] = geometry;
  expect(mentions).not.toBeNull();
  expect(longLine).not.toBeNull();
  expect(longWord).not.toBeNull();
  // The message column uses the full available width next to the avatar.
  expect(mentions!.pWidth).toBeGreaterThanOrEqual(mentions!.bodyWidth - 1);
  expect(mentions!.pWidth).toBeGreaterThan(mentions!.rowWidth * 0.7);
  expect(Math.abs(mentions!.rowRight - mentions!.pRight - 10)).toBeLessThanOrEqual(3);
  expect(Math.abs(longLine!.bodyRight - longLine!.pRight)).toBeLessThanOrEqual(1);
  // A long unbroken string wraps and never causes horizontal scroll.
  expect(longWord!.pScrollWidth).toBeLessThanOrEqual(longWord!.pClientWidth + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // The message avatar shows the real picture for a user who has one.
  const messageAvatar = page.getByTestId("message-row").filter({ hasText: messages[0].slice(0, 24) }).first().locator('img[alt="amaka-eze avatar"]');
  await expect(messageAvatar).toHaveAttribute("src", /\/avatars\/small\/.+/);

  // The notification card avatar has no ring around it.
  const card = page.getByTestId("notification-card").filter({ hasText: "Welcome to Design Lab" }).first();
  await expect(card).toBeVisible();
  const row = page.getByTestId("message-row").filter({ hasText: "Welcome to Design Lab" }).first();
  const cardAvatar = row.locator('img[alt="amaka-eze avatar"]').first();
  await expect(cardAvatar).toHaveAttribute("src", /\/avatars\/small\/.+/);
  const ring = await cardAvatar.evaluate((image) => {
    const root = image.closest('[data-testid="message-row"]');
    let node = image.parentElement;
    while (node && node !== root) {
      const shadow = getComputedStyle(node).boxShadow;
      if (shadow && shadow !== "none") return shadow;
      node = node.parentElement;
    }
    return null;
  });
  expect(ring).toBeNull();
});
