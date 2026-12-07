importScripts("/pwa-version.js");

const BUILD = self.SQUARE_PWA_VERSION;
const parameters = new URL(self.location.href).searchParams;
const requestedSeason = parameters.get("season");
const SEASON = requestedSeason === "christmas" ? "christmas" : "normal";
const ICON_HASH = parameters.get("icon") || "unknown";
const CACHE_SUFFIX = `${BUILD}-${SEASON}-${ICON_HASH}`;
const PRECACHE = `square-pwa-shell-${CACHE_SUFFIX}`;
const RUNTIME = `square-pwa-runtime-${CACHE_SUFFIX}`;
const PRECACHE_URLS = ["/offline.html"];

async function activeBrandAssets() {
  const response = await fetch(`/manifest.webmanifest?season=${SEASON}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not load active brand manifest (${response.status})`);
  const manifest = await response.json();
  if (!Array.isArray(manifest.icons) || typeof manifest.icons[0]?.src !== "string") {
    throw new Error("Active brand manifest does not declare icons");
  }
  const directory = manifest.icons[0].src.slice(0, manifest.icons[0].src.lastIndexOf("/") + 1);
  const logos = [
    "logo-32-1x.webp", "logo-32-2x.webp", "logo-32-3x.webp",
    "logo-48-1x.webp", "logo-48-2x.webp", "logo-48-3x.webp",
    "logo-64-1x.webp", "logo-64-2x.webp", "logo-64-3x.webp",
    "logo-96-1x.webp", "logo-96-2x.webp", "logo-96-3x.webp",
    "logo-512.png", "logo-512.webp",
    "apple-touch-icon.png", "favicon.ico", "favicon-32.png", "favicon-48.png",
  ];
  return [
    ...manifest.icons.map((icon) => icon.src),
    ...logos.map((filename) => `${directory}${filename}`),
  ];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(PRECACHE);
      const response = await fetch("/pwa-precache.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`Could not load precache manifest (${response.status})`);
      const generated = await response.json();
      if (!Array.isArray(generated)) throw new Error("Precache manifest is invalid");
      const assets = generated.filter((asset) =>
        typeof asset === "string" &&
        (asset.startsWith("/_next/static/") || asset.startsWith("/avatars/")),
      );
      const brandAssets = await activeBrandAssets();
      await cache.addAll([...new Set([...PRECACHE_URLS, ...assets, ...brandAssets])]);
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("square-pwa-") && key !== PRECACHE && key !== RUNTIME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

function isAuthOrApi(pathname) {
  return pathname.startsWith("/api/") ||
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/signup" ||
    pathname.startsWith("/signup/") ||
    pathname.startsWith("/auth/");
}

function isCacheableResponse(response) {
  return response.ok &&
    !response.headers.has("set-cookie") &&
    !/\bno-store\b/i.test(response.headers.get("cache-control") || "");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isAuthOrApi(url.pathname)) {
    event.respondWith(fetch(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request, { cache: "no-store" }).catch(async () => {
        const offline = await caches.match("/offline.html");
        return offline || Response.error();
      }),
    );
    return;
  }

  const immutableStatic =
    url.pathname.startsWith("/_next/static/") &&
    request.destination !== "document";
  const avatarOrIcon =
    url.pathname.startsWith("/avatars/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/brand/");
  const fontRequest =
    request.destination === "font" || /\.(?:woff2?|ttf|otf)$/i.test(url.pathname);

  if (!immutableStatic && !avatarOrIcon && !fontRequest) return;

  event.respondWith(
    caches.open(RUNTIME).then(async (cache) => {
      const cached = await caches.match(request);
      if (fontRequest) {
        const refresh = fetch(request).then((response) => {
          if (isCacheableResponse(response)) void cache.put(request, response.clone());
          return response;
        }).catch((error) => {
          if (cached) return cached;
          throw error;
        });
        return cached || refresh;
      }
      if (cached) return cached;
      try {
        const response = await fetch(request);
        const immutable = immutableStatic && /\bimmutable\b/i.test(response.headers.get("cache-control") || "");
        if (isCacheableResponse(response) && (avatarOrIcon || immutable)) {
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    }),
  );
});
