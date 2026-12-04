importScripts("/pwa-version.js");

const BUILD = self.SQUARE_PWA_VERSION;
const PRECACHE = `square-pwa-shell-${BUILD}`;
const RUNTIME = `square-pwa-runtime-${BUILD}`;
const PRECACHE_URLS = [
  "/offline.html",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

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
      await cache.addAll([...PRECACHE_URLS, ...assets]);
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
      fetch(request).catch(async () => {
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
    url.pathname.startsWith("/avatars/") || url.pathname.startsWith("/icons/");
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
