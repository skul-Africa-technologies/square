import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveBuildCommit } from "../scripts/build-version.mjs";

const require = createRequire(import.meta.url);
const frontendPackage = JSON.parse(readFileSync(resolve(import.meta.dirname, "package.json"), "utf8"));
const commit = resolveBuildCommit(resolve(import.meta.dirname, ".."));
const appVersion = `${frontendPackage.version}+${commit}`;

const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  process.env.NODE_ENV === "development" ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com" : "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
  "connect-src 'self' https://api.cloudinary.com https://res.cloudinary.com https://cloudflareinsights.com",
  "media-src 'self' blob: https://res.cloudinary.com",
  "worker-src 'self'",
  "manifest-src 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const baseConfig = {
  // Standalone output keeps the server footprint small on a tiny container.
  output: "standalone",
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },
  transpilePackages: ["@square/shared"],
  poweredByHeader: false,
  devIndicators: false,
  images: {
    // Keep the optimiser cache bounded in memory and on disk.
    minimumCacheTTL: 60,
    // Remote Cloudinary images are served directly by the Avatar and
    // ClusterIcon components, so the optimiser does not resize them.
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
  },
  experimental: {
    // Keep visited dynamic pages in the client router cache for a short while.
    staleTimes: { dynamic: 300, static: 1800 },
  },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
        ],
      },
      {
        source: "/brand/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/pwa-precache.json",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      {
        source: "/pwa-version.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      {
        source: "/api/version",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
  webpack(config, { dev }) {
    if (!dev) config.resolve.alias["./mock$"] = false;
    return config;
  },
};

let config = baseConfig;
if (process.env.ANALYZE === "true") {
  const withBundleAnalyzer = require("@next/bundle-analyzer");
  config = withBundleAnalyzer({ enabled: true })(baseConfig);
}

export default config;
