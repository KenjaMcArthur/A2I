import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Empty when .env is missing, so "pnpm install" still works; commands that need the database will say so.
    url: process.env.DATABASE_URL ?? "",
  },
});
