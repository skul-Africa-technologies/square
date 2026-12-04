import { expect, test } from "@playwright/test";

test("the linked manifest and declared icons are served", async ({ page }) => {
  await page.goto("/login");
  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).toHaveAttribute("href", "/manifest.webmanifest");

  const response = await page.request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);
  const manifest = await response.json() as {
    name: string;
    short_name: string;
    scope: string;
    display: string;
    icons: Array<{ src: string; sizes: string }>;
  };
  expect(manifest).toMatchObject({
    name: "Square",
    short_name: "Square",
    scope: "/",
    display: "standalone",
  });
  for (const icon of manifest.icons) {
    expect((await page.request.get(icon.src)).ok()).toBe(true);
  }
});

test("login and signup expose an install button that invokes the browser prompt", async ({ page }) => {
  for (const route of ["/login", "/signup"]) {
    await page.goto(route);
    await page.evaluate(() => {
      localStorage.removeItem("square:pwa-installed");
      localStorage.removeItem("square:pwa-install-dismissed-until");
    });
    await page.reload();
    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: "accepted"; platform: string }>;
      };
      event.prompt = async () => {};
      event.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" });
      window.dispatchEvent(event);
    });
    const installButton = page.getByRole("button", { name: "Install Square" });
    await expect(installButton).toBeVisible();
    await installButton.click();
    await expect(installButton).toBeHidden();
  }
});

test("iOS login opens the Safari home-screen instructions", async ({ page }) => {
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
    });
    Object.defineProperty(navigator, "platform", { configurable: true, get: () => "iPhone" });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Install Square" }).click();
  const dialog = page.getByRole("dialog", { name: "Install Square" });
  await expect(dialog).toContainText("Open this page in Safari");
  await expect(dialog).toContainText("Add to Home Screen");
  await expect(dialog).toContainText("Tap Add");
});

test("Android login invokes the native install prompt", async ({ page }) => {
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () => "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.waitForFunction(() =>
    (window as Window & { __squareInstallPromptCaptureReady?: boolean }).__squareInstallPromptCaptureReady
  );
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted"; platform: string }>;
    };
    event.prompt = async () => {
      (window as Window & { installPromptCalled?: boolean }).installPromptCalled = true;
    };
    event.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" });
    window.dispatchEvent(event);
  });
  await expect.poll(() => page.evaluate(() =>
    Boolean((window as Window & { __squareInstallPrompt?: unknown }).__squareInstallPrompt)
  )).toBe(true);

  const installButton = page.getByRole("button", { name: "Install Square" });
  await expect(installButton).toBeVisible();
  await expect(installButton).toHaveCSS("bottom", "72px");
  await installButton.click();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { installPromptCalled?: boolean }).installPromptCalled
  )).toBe(true);
  await expect(installButton).toBeHidden();
});

test("the mobile account menu includes the install action", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.evaluate(async () => {
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "nobis" }),
    });
    if (!response.ok) throw new Error("Could not establish the mock session");
  });
  await page.goto("/home");
  await page.waitForFunction(() =>
    (window as Window & { __squareInstallPromptCaptureReady?: boolean }).__squareInstallPromptCaptureReady
  );
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "dismissed"; platform: string }>;
    };
    event.prompt = async () => {};
    event.userChoice = Promise.resolve({ outcome: "dismissed", platform: "web" });
    window.dispatchEvent(event);
  });
  await page.locator(".mobile-user-bar button[aria-expanded]").click();

  await expect(page.getByRole("menuitem", { name: "Install Square" })).toBeVisible();
});

test("the install button is not offered in standalone mode", async ({ page }) => {
  await page.context().addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const media = matchMedia(query);
      if (query === "(display-mode: standalone)") {
        Object.defineProperty(media, "matches", { configurable: true, value: true });
      }
      return media;
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Install Square" })).toHaveCount(0);
});

test("a minimum-version response opens the non-dismissible required-update screen", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(() => window.dispatchEvent(new Event("square:client-upgrade-required")));
  const required = page.getByRole("dialog", { name: "Update required" });
  await expect(required).toBeVisible();
  await expect(required.getByRole("button", { name: "Update now" })).toBeVisible();
});

test("offline events show the retry screen", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
});
