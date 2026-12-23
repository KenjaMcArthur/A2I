import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "node:path";

/**
 * pnpm eval:scorecard: the results scorecard (milestone 8). Separate from pnpm check because it loads every
 * synthetic case. Same test database and settings as vitest.config.ts.
 */
export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  resolve: { alias: { "server-only": path.resolve(__dirname, "tests/support/server-only-stub.ts") } },
  test: {
    include: ["tests/scorecard/**/*.test.ts"],
    setupFiles: ["tests/support/use-test-database.ts"],
    globalSetup: ["tests/support/migrate-test-database.ts"],
    fileParallelism: false,
    testTimeout: 600_000,
    hookTimeout: 60_000,
  },
});
