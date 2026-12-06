import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("capture baseline brand screens", async ({ page }) => {
  test.setTimeout(180_000);
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    for (const [name, path] of [["login", "/login"], ["signup", "/signup"]] as const) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1000);
      const directory = "/workspaces/square/docs/design/logo-refresh/before";
      await mkdir(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/${viewport.width}x${viewport.height}-${name}.png` });
    }
    await page.evaluate(async () => {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: "nobis" }),
      });
      if (!response.ok) throw new Error("Could not establish mock session");
    });
    for (const [name, path] of [["home", "/home"], ["dm", "/dm/dm1"], ["settings", "/settings"]] as const) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1500);
      await page.screenshot({
        path: `/workspaces/square/docs/design/logo-refresh/before/${viewport.width}x${viewport.height}-${name}.png`,
      });
    }
    await page.context().clearCookies();
  }
  await expect(page).toHaveURL(/\/settings$/);
});
