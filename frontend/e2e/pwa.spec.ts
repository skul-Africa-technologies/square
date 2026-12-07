import { expect, test } from "@playwright/test";
import brandAssets from "../lib/brand-assets.generated.json";

test("the linked manifest and declared icons are served", async ({ page }) => {
  await page.goto("/login");
  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).not.toHaveCount(0);
  for (let index = 0; index < await manifestLink.count(); index += 1) {
    await expect(manifestLink.nth(index)).toHaveAttribute("href", /\/manifest\.webmanifest\?season=(normal|christmas)/);
  }
  const faviconLinks = page.locator('link[rel="icon"]#square-favicon');
  await expect(faviconLinks).not.toHaveCount(0);
  for (let index = 0; index < await faviconLinks.count(); index += 1) {
    await expect(faviconLinks.nth(index)).toHaveAttribute("href", /\/brand\/(normal|christmas)\/[a-f0-9]+\/favicon\.ico/);
  }
  const appleTouchLinks = page.locator('link[rel="apple-touch-icon"]#square-apple-touch-icon');
  await expect(appleTouchLinks).not.toHaveCount(0);
  for (let index = 0; index < await appleTouchLinks.count(); index += 1) {
    await expect(appleTouchLinks.nth(index)).toHaveAttribute("href", /\/brand\/(normal|christmas)\/[a-f0-9]+\/apple-touch-icon\.png/);
  }

  const response = await page.request.get("/manifest.webmanifest?season=normal");
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("application/manifest+json");
  expect(response.headers()["cache-control"]).toContain("no-cache");
  const manifest = await response.json() as {
    name: string;
    short_name: string;
    id: string;
    start_url: string;
    scope: string;
    display: string;
    related_applications: Array<{ platform: string; url: string }>;
    icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
  };
  expect(manifest).toMatchObject({
    name: "Square",
    short_name: "Square",
    id: "/",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    related_applications: [{
      platform: "webapp",
      url: `${new URL(page.url()).origin}/manifest.webmanifest`,
    }],
  });
  expect(manifest.icons.map(({ purpose }) => purpose)).toEqual(["any", "any", "maskable", "monochrome"]);
  expect(manifest.icons.map(({ sizes }) => sizes)).toEqual(["192x192", "512x512", "512x512", "512x512"]);
  for (const icon of manifest.icons) {
    expect(icon.src).toMatch(/^\/brand\/normal\/[a-f0-9]+\/icon-/);
    const iconResponse = await page.request.get(icon.src);
    expect(iconResponse.status()).toBe(200);
    expect(iconResponse.headers()["content-type"]).toContain(icon.type);
    expect(iconResponse.headers()["cache-control"]).toContain("immutable");
    const bytes = await iconResponse.body();
    expect(bytes.readUInt32BE(16)).toBe(Number(icon.sizes.split("x")[0]));
    expect(bytes.readUInt32BE(20)).toBe(Number(icon.sizes.split("x")[1]));
  }

  const christmasResponse = await page.request.get("/manifest.webmanifest?season=christmas");
  const christmas = await christmasResponse.json() as typeof manifest;
  expect(christmasResponse.ok()).toBe(true);
  expect(christmas).toMatchObject({ id: manifest.id, start_url: manifest.start_url, scope: manifest.scope });
  expect(christmas.related_applications).toEqual(manifest.related_applications);
  expect(christmas.icons.map(({ src }) => src)).not.toEqual(manifest.icons.map(({ src }) => src));
  for (const icon of christmas.icons) {
    const iconResponse = await page.request.get(icon.src);
    expect(iconResponse.status()).toBe(200);
    expect(iconResponse.headers()["content-type"]).toContain(icon.type);
  }

  const serviceWorker = await page.request.get("/sw.js", { maxRedirects: 0 });
  expect(serviceWorker.status()).toBe(200);
  expect(serviceWorker.headers()["content-type"]).toContain("application/javascript");
  expect(await serviceWorker.text()).toContain('addEventListener("fetch"');
});

test("an installed user sees a changed icon notice once", async ({ page }) => {
  await page.context().addInitScript(() => {
    localStorage.setItem("square:icon-version", JSON.stringify({
      season: "normal",
      normalHash: "previous-normal",
      christmasHash: "previous-christmas",
    }));
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () => "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
    });
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const media = matchMedia(query);
      if (query === "(display-mode: standalone)") {
        Object.defineProperty(media, "matches", { configurable: true, value: true });
      }
      return media;
    };
  });
  await page.goto("/login");
  const notice = page.getByRole("dialog", { name: "Square has a new app icon" });
  await expect(notice).toContainText("within a day or two");
  await expect(notice).toContainText("install it again");
  await notice.getByRole("button", { name: "Got it" }).click();
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Square has a new app icon" })).toHaveCount(0);
});

test("the icon notice has no Apple-specific install instructions", async ({ page }) => {
  await page.context().addInitScript(() => {
    localStorage.setItem("square:icon-version", JSON.stringify({
      season: "normal",
      normalHash: "previous-normal",
      christmasHash: "previous-christmas",
    }));
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)",
    });
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
  });
  await page.goto("/login");
  const notice = page.getByRole("dialog", { name: "Square has a new app icon" });
  await expect(notice).toContainText("It will update automatically soon.");
  await expect(notice).not.toContainText(/Safari|Share|Add to Home Screen/i);
});

test("browser tabs do not receive installed-icon notices", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("square:icon-version", JSON.stringify({
      season: "normal",
      normalHash: "previous-normal",
      christmasHash: "previous-christmas",
    }));
  });
  await page.goto("/login");
  await expect(page.getByRole("dialog", { name: "Square has a new app icon" })).toHaveCount(0);
});

test("the install button is hidden for iPhone, iPad, and touch-enabled iPadOS", async ({ page }) => {
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)",
    });
    Object.defineProperty(navigator, "platform", { configurable: true, get: () => "iPhone" });
  });
  await page.goto("/login");
  await page.waitForFunction(() =>
    (window as Window & { __squareInstallProviderReady?: boolean }).__squareInstallProviderReady
  );
  await expect(page.getByRole("button", { name: "Install Square" })).toHaveCount(0);
  await expect(page.getByText(/Safari|Add to Home Screen/i)).toHaveCount(0);
});

test("a captured install event invokes the native prompt without opening a sheet", async ({ page }) => {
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
    (window as Window & { installPromptCalled?: boolean }).installPromptCalled = false;
    event.prompt = async () => {
      (window as Window & { installPromptCalled?: boolean }).installPromptCalled = true;
    };
    event.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" });
    window.dispatchEvent(event);
  });
  await page.waitForFunction(() =>
    (window as Window & { __squareInstallProviderReady?: boolean }).__squareInstallProviderReady
  );
  await expect.poll(() => page.evaluate(() =>
    Boolean((window as Window & { __squareInstallPrompt?: unknown }).__squareInstallPrompt)
  )).toBe(true);

  const installButton = page.getByRole("button", { name: "Install Square" });
  await expect(installButton).toBeVisible();
  await installButton.click();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { installPromptCalled?: boolean }).installPromptCalled
  )).toBe(true);
  await expect(installButton).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Install Square" })).toHaveCount(0);
});

test("Android without an install event gets the one-line browser-menu guidance", async ({ page }) => {
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () => "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile",
    });
  });
  await page.goto("/login");
  await page.waitForFunction(() =>
    (window as Window & { __squareInstallProviderReady?: boolean }).__squareInstallProviderReady
  );
  await page.getByRole("button", { name: "Install Square" }).click();
  const sheet = page.getByRole("dialog", { name: "Install Square" });
  await expect(sheet.locator("p")).toHaveText(
    "Open the browser menu (three dots) and tap Install app or Add to Home screen.",
  );
  await expect(sheet).not.toContainText(/Safari/i);
  await expect(sheet.locator("p")).toHaveCount(1);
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

test("the install button is hidden in standalone mode", async ({ page }) => {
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
  await page.goto("/login");
  await page.waitForFunction(() =>
    (window as Window & { __squareInstallProviderReady?: boolean }).__squareInstallProviderReady
  );
  await expect(page.getByRole("button", { name: "Install Square" })).toHaveCount(0);
});

test("the install button is hidden when a related app is installed", async ({ page }) => {
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "getInstalledRelatedApps", {
      configurable: true,
      value: async () => [{ platform: "webapp", url: "https://example.test/manifest.webmanifest" }],
    });
  });
  await page.goto("/login");
  await page.waitForFunction(() =>
    (window as Window & { __squareInstallProviderReady?: boolean }).__squareInstallProviderReady
  );
  await expect(page.getByRole("button", { name: "Install Square" })).toHaveCount(0);
});

test("the PWA debug query shows install diagnostics", async ({ page }) => {
  await page.goto("/login?pwa-debug=1");
  const overlay = page.locator("aside").filter({ hasText: "PWA debug" });
  await expect(overlay).toBeVisible();
  await expect(overlay).toContainText("User agent");
  await expect(overlay).toContainText("Event captured");
  await expect(overlay).toContainText("/manifest.webmanifest");
  await expect(overlay).toContainText("Manifest fetched");
});

test("a minimum-version response opens the non-dismissible required-update screen", async ({ page }) => {
  await page.goto("/login");
  await page.waitForTimeout(150);
  await page.evaluate(() => window.dispatchEvent(new Event("square:client-upgrade-required")));
  const required = page.getByRole("dialog", { name: "Update required" });
  await expect(required).toBeVisible();
  await expect(required.getByRole("button", { name: "Update now" })).toBeVisible();
});

test("offline events show the retry screen", async ({ page }) => {
  await page.goto("/login");
  await page.waitForFunction(() =>
    (window as Window & { __squareInstallProviderReady?: boolean }).__squareInstallProviderReady
  );
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
});

test("unread data does not render notification badges in the left strip", async ({ page }) => {
  await page.goto("/login");
  const sessionResponse = await page.request.post("/api/session", {
    data: { userId: "nobis" },
  });
  expect(sessionResponse.ok()).toBe(true);
  await page.goto("/home");
  await page.waitForLoadState("networkidle");
  const strip = page.locator('.strip-fixed[data-testid="strip"]');
  await expect(strip.locator(".sr-only").filter({ hasText: /\d+\s+unread/i })).toHaveCount(0);
  await expect(strip.locator('svg polygon[stroke="var(--blue)"]')).toHaveCount(0);
});

test("the strip logo has no hex container and keeps its center on mobile and desktop", async ({ page }) => {
  const sessionResponse = await page.request.post("/api/session", {
    data: { userId: "nobis" },
  });
  expect(sessionResponse.ok()).toBe(true);
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/home");
    const home = page.locator('.strip-fixed[data-testid="strip"] [aria-label="Home"]');
    const logo = home.locator(".strip-home-logo:visible");
    const image = logo.locator("img");
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

    const imageSrc = decodeURIComponent(await image.getAttribute("src") || "");
    const overriddenSeason = process.env.NEXT_PUBLIC_SEASON_OVERRIDE;
    if (overriddenSeason === "normal" || overriddenSeason === "christmas") {
      expect(imageSrc).toContain(`/brand/${overriddenSeason}/`);
    }
    const brand = imageSrc.includes("/christmas/") ? brandAssets.christmas : brandAssets.normal;
    const imageBox = await image.boundingBox();
    const homeBox = await home.boundingBox();
    const stripBox = await page.locator('.strip-fixed[data-testid="strip"]').boundingBox();
    const actualViewport = page.viewportSize()!;
    expect(stripBox!.width).toBe(viewport.width < 768 ? 56 : 84);
    expect(homeBox!.width).toBe(44);
    expect(homeBox!.height).toBe(44);
    const sCenterX = imageBox!.x + imageBox!.width * (brand.sBounds.left + brand.sBounds.width / 2) / brand.logoSize.width;
    const sCenterY = imageBox!.y + imageBox!.height * (brand.sBounds.top + brand.sBounds.height / 2) / brand.logoSize.height;
    expect(Math.abs(sCenterX - (homeBox!.x + homeBox!.width / 2))).toBeLessThan(1);
    expect(Math.abs(sCenterY - (homeBox!.y + homeBox!.height / 2))).toBeLessThan(1);
    expect(imageBox!.x).toBeGreaterThanOrEqual(stripBox!.x);
    expect(imageBox!.x + imageBox!.width).toBeLessThanOrEqual(stripBox!.x + stripBox!.width);
    expect(imageBox!.y).toBeGreaterThanOrEqual(0);
    expect(imageBox!.y + imageBox!.height).toBeLessThanOrEqual(actualViewport!.height);
    await expect(home.locator("svg")).toHaveCount(0);

    const styles = await logo.evaluate((element) => {
      const link = element.closest("a[aria-label='Home']");
      const values: Array<{ backgroundColor: string; borderWidth: string }> = [];
      let current: HTMLElement | null = element as HTMLElement;
      while (current && link) {
        const style = getComputedStyle(current);
        values.push({ backgroundColor: style.backgroundColor, borderWidth: style.borderWidth });
        if (current === link) break;
        current = current.parentElement;
      }
      return values;
    });
    expect(styles.length).toBeGreaterThan(0);
    expect(styles.every(({ backgroundColor, borderWidth }) =>
      backgroundColor === "rgba(0, 0, 0, 0)" && Number.parseFloat(borderWidth) === 0
    )).toBe(true);
  }
});
