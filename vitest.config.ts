import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "node:path";

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  resolve: {
    // "server-only" stops server code leaking to the browser; in tests it is a harmless no-op.
    alias: { "server-only": path.resolve(__dirname, "tests/support/server-only-stub.ts") },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    setupFiles: ["tests/support/use-test-database.ts"],
    globalSetup: ["tests/support/migrate-test-database.ts"],
    fileParallelism: false, // integration tests share one test database
  },
});
