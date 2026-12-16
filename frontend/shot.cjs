const { chromium } = require("@playwright/test");
(async () => {
  const base = "http://localhost:3000";
  const browser = await chromium.launch();
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport });
    await ctx.addCookies([{ name: "sq_session", value: "u1", url: base }]);
    const page = await ctx.newPage();
    await page.goto(base + "/c/design-lab/general", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(4000);
    const tag = viewport.width === 1280 ? "desktop" : "mobile";
    await page.screenshot({ path: `/tmp/card-after-${tag}.png` });
    await ctx.close();
  }
  await browser.close();
  console.log("done");
})();
