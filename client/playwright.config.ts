import { defineConfig } from "@playwright/test";

// e2e of the whole path: browser → dev server → /api proxy → API → the test database.
// Needs Postgres (`cd ../server && bun run db:up`). Run: `bun run e2e`.
// Its own ports, and never an already running server: that one could be on the dev database.
const API = "http://127.0.0.1:8791";
// "localhost", not 127.0.0.1: the Vite dev server listens on the IPv6 loopback here.
const WEB = "http://localhost:5183";

export default defineConfig({
  testDir: "features",
  testMatch: "**/*.e2e.ts",
  // One at a time: the two servers and the test database are shared.
  workers: 1,
  // A test answers the whole quiz by hand, then watches the show: about a minute.
  timeout: 180_000,
  expect: { timeout: 10_000 },
  // The one retry is there to record a trace. A test that needs it still fails the run.
  retries: 1,
  failOnFlakyTests: true,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: WEB,
    viewport: { width: 360, height: 700 },
    screenshot: "on",
    trace: "on-first-retry",
  },
  webServer: [
    {
      command: "bun run e2e:server",
      cwd: "../server",
      url: `${API}/api/questions`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: "bun run dev --port 5183 --strictPort",
      url: WEB,
      env: { API_PROXY_TARGET: API },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
