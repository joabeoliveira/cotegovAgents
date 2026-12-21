/**
 * Playwright E2E configuration for Cotegov Agents (Nivel A0).
 *
 * Run locally with:
 *   npx --prefix apps/web playwright test
 * or with a custom target URL:
 *   E2E_BASE_URL=http://127.0.0.1:3000 npx --prefix apps/web playwright test
 */

const baseURL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";

const config = {
  testDir: "./e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  fullyParallel: false,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium" as const,
      },
    },
  ],
};

export default config;
