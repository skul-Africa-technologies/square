import { defineConfig } from "@playwright/test";
const port = process.env.PLAYWRIGHT_PORT || "3100";
const host = process.env.PLAYWRIGHT_HOST || "localhost";
// E2E tests write data. They must never target production.
if (process.env.SQUARE_TEST_ENV !== "1") {
  throw new Error(
    "Refusing to run e2e tests: set SQUARE_TEST_ENV=1 and use a local test server. E2e tests must never write to production."
  );
}
if (!["localhost", "127.0.0.1", "::1"].includes(host) && !host.endsWith(".localhost")) {
  throw new Error(`Refusing to run e2e tests against non-local host "${host}".`);
}
const distDir = process.env.PLAYWRIGHT_DIST_DIR || ".next-e2e-dev";
const mockDms = process.env.PLAYWRIGHT_MOCK_DMS || "true";
const mockMessages = process.env.PLAYWRIGHT_MOCK_MESSAGES || "true";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: `http://${host}:${port}`, headless: true },
  webServer: {
    command: `NEXT_PUBLIC_USE_MOCK=true NEXT_PUBLIC_USE_MOCK_AUTH=true NEXT_PUBLIC_USE_MOCK_DMS=${mockDms} NEXT_PUBLIC_USE_MOCK_MESSAGES=${mockMessages} NEXT_DIST_DIR=${distDir} ./node_modules/.bin/next dev -p ${port}`,
    url: `http://${host}:${port}`,
    reuseExistingServer: process.env.PLAYWRIGHT_REUSE_SERVER === "true",
    timeout: 120000,
  },
});
