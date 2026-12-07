import { expect, test, type Page } from "@playwright/test";

async function establishMockSession(page: Page) {
  const response = await page.request.post("/api/session", { data: { userId: "nobis" } });
  expect(response.ok()).toBe(true);
}

async function mockOldServiceWorkerAndCaches(page: Page) {
  await page.addInitScript(() => {
    const key = "__squareRecoveryTestState";
    const state = JSON.parse(sessionStorage.getItem(key) || '{"deletedCaches":[],"unregistered":[]}') as {
      deletedCaches: string[];
      unregistered: string[];
    };
    const save = () => sessionStorage.setItem(key, JSON.stringify(state));
    const registrations = [
      {
        active: { scriptURL: `${location.origin}/sw.js?build=old` },
        waiting: null,
        installing: null,
        unregister: async () => {
          state.unregistered.push("square");
          save();
          return true;
        },
      },
      {
        active: { scriptURL: `${location.origin}/other-sw.js` },
        waiting: null,
        installing: null,
        unregister: async () => {
          state.unregistered.push("other");
          save();
          return true;
        },
      },
    ];
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistrations: async () => registrations },
    });
    Object.defineProperty(window, "caches", {
      configurable: true,
      value: {
        keys: async () => ["square-pwa-shell-old", "square-pwa-runtime-old", "user-data-cache"],
        delete: async (cacheName: string) => {
          state.deletedCaches.push(cacheName);
          save();
          return true;
        },
      },
    });
  });
}

async function recoveryState(page: Page) {
  return page.evaluate(() => JSON.parse(
    sessionStorage.getItem("__squareRecoveryTestState") || "{}",
  ) as { deletedCaches: string[]; unregistered: string[] });
}

test("a stale shell and missing chunk recover to Home once", async ({ page }) => {
  await establishMockSession(page);
  await mockOldServiceWorkerAndCaches(page);
  let chunkRequests = 0;
  await page.route("**/__test-old-chunk.js", async (route) => {
    chunkRequests += 1;
    await route.fulfill({
      status: chunkRequests === 1 ? 404 : 200,
      contentType: "application/javascript",
      body: "",
    });
  });

  await page.goto("/recovery-test?mode=once");
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("heading", { name: "Discover" })).toBeVisible();
  expect(chunkRequests).toBe(2);
  const state = await recoveryState(page);
  expect(state.deletedCaches).toEqual(["square-pwa-shell-old", "square-pwa-runtime-old"]);
  expect(state.unregistered).toEqual(["square"]);
});

test("a repeated chunk failure shows the error screen without a reload loop", async ({ page }) => {
  await establishMockSession(page);
  await mockOldServiceWorkerAndCaches(page);
  let chunkRequests = 0;
  await page.route("**/__test-old-chunk.js", async (route) => {
    chunkRequests += 1;
    await route.fulfill({ status: 404, contentType: "application/javascript", body: "" });
  });

  await page.goto("/recovery-test?mode=loop");
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset app" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(chunkRequests).toBe(2);
  const state = await recoveryState(page);
  expect(state.deletedCaches).toEqual(["square-pwa-shell-old", "square-pwa-runtime-old"]);
  expect(state.unregistered).toEqual(["square"]);
});

test("a render error displays the recovery screen", async ({ page }) => {
  await establishMockSession(page);
  await page.goto("/recovery-test?mode=render");
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
});
