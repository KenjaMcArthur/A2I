import "dotenv/config";
import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests drive a real browser against a production build of the app,
 * connected to the separate TEST database (never your working data).
 * First time on a new machine: pnpm exec playwright install chromium
 */
const PORT = 3100;
const testDb = process.env.DATABASE_URL_TEST ?? "";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        // Optional: point at an already-installed Chrome instead of Playwright's download.
        launchOptions: process.env.PLAYWRIGHT_CHROME_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROME_PATH } : {},
      },
    },
  ],
  webServer: {
    command: `pnpm build && pnpm start --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: false,
    // Test database, a temporary upload folder, and recorded AI answers (no API key, no cost).
    env: { DATABASE_URL: testDb, A2IK_AI_PROVIDER: "fixture", A2IK_STORAGE_DIR: path.join(os.tmpdir(), "a2ik-e2e-storage"),
      // A key of their own, so tests never touch your real document key.
      A2IK_KEY_FILE: path.join(os.tmpdir(), "a2ik-e2e-storage", "key", "document-key.txt"),
      A2IK_BACKUP_FOLDER: path.join(os.tmpdir(), "a2ik-e2e-backups"),
      // Decks are saved to a temporary folder and PowerPoint is not started during tests.
      A2IK_DECK_FOLDER: path.join(os.tmpdir(), "a2ik-e2e-decks"), A2IK_DECK_OPEN: "off" },
  },
});
