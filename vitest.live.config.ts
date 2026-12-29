import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "node:path";

/** pnpm eval:brij: live AI accuracy. Never part of pnpm check. Uses the test database, like vitest.config.ts. */
export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: { alias: { "server-only": path.resolve(__dirname, "tests/support/server-only-stub.ts") } },
  test: {
    include: ["tests/live-eval/**/*.test.ts"],
    setupFiles: ["tests/support/use-test-database.ts"],
    globalSetup: ["tests/support/migrate-test-database.ts"],
    fileParallelism: false,
    testTimeout: 3_600_000,
    hookTimeout: 60_000,
    disableConsoleIntercept: true,
  },
});
