import { defineConfig } from "@playwright/test";
const port = process.env.PLAYWRIGHT_PORT || "3100";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: `http://localhost:${port}`, headless: true },
  webServer: {
    command: `NEXT_PUBLIC_USE_MOCK=true NEXT_PUBLIC_USE_MOCK_AUTH=true NEXT_DIST_DIR=.next-e2e-dev ./node_modules/.bin/next dev -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120000,
  },
});
