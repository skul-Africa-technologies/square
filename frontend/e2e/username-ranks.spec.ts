import { expect, test } from "@playwright/test";
import { getRank } from "@square/shared";

const screens = [
  "/messages",
  "/dm/dm1",
  "/c/web3-club/general",
  "/search",
  "/u/amaka-eze",
  "/settings",
];

test.beforeEach(async ({ page }) => {
  const response = await page.request.post("/api/session", { data: { userId: "u1" } });
  expect(response.ok()).toBe(true);
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`rank usernames at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const route of screens) {
      test(`${route} renders unclipped usernames in Kaushan Script`, async ({ page }) => {
        await page.goto(route);
        const usernames = page.locator(".rank-username");
        await expect(usernames.first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const styles = await usernames.evaluateAll(elements => elements.map(element => {
          const style = getComputedStyle(element);
          const rank = element.getAttribute("data-rank") || "nobis";
          return {
            text: element.textContent || "",
            rank,
            family: style.fontFamily,
            color: style.color,
            backgroundClip: style.backgroundClip,
            backgroundImage: style.backgroundImage,
            scrollHeight: element.scrollHeight,
            clientHeight: element.clientHeight,
          };
        }));

        expect(await page.evaluate(() => document.fonts.check('14px "Kaushan Script"'))).toBe(true);
        if (route === "/search") {
          expect(await page.getByRole("searchbox").evaluate(element => getComputedStyle(element).fontFamily)).not.toContain("Kaushan Script");
        }
        for (const style of styles) {
          const rank = getRank(style.rank) ?? getRank("nobis")!;
          expect(style.text.startsWith("#")).toBe(true);
          expect(style.text).not.toContain("##");
          expect(style.text).toBe(style.text.toLowerCase());
          expect(style.family).toContain("Kaushan Script");
          expect(style.scrollHeight).toBeLessThanOrEqual(style.clientHeight + 1);
          if (rank.key === "infinity") {
            expect(style.backgroundClip).toBe("text");
            expect(style.backgroundImage).toContain("linear-gradient");
          } else {
            const [r, g, b] = rank.textColor.match(/[A-Fa-f0-9]{2}/g)!.map(value => parseInt(value, 16));
            expect(style.color).toBe(`rgb(${r}, ${g}, ${b})`);
          }
        }
      });
    }

    test("mention autocomplete uses rank usernames while message mentions stay blue chips", async ({ page }) => {
      await page.goto("/c/web3-club/general");
      const composer = page.getByRole("combobox", { name: "Message" });
      await composer.fill("@");
      const options = page.getByRole("listbox", { name: "Mention members" }).locator(".rank-username");
      await expect(options.first()).toBeVisible();
      expect(await options.first().evaluate(element => getComputedStyle(element).fontFamily)).toContain("Kaushan Script");
      expect(await composer.evaluate(element => element.classList.contains("font-rank"))).toBe(false);

      await page.goto("/c/web3-club/general");
      const mention = page.getByTestId("mention-pill").first();
      await expect(mention).toBeVisible();
      expect(await mention.evaluate(element => element.classList.contains("text-blue"))).toBe(true);
    });
  });
}
