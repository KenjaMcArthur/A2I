import "dotenv/config";
import { execSync } from "node:child_process";

/** Before the test run: bring the test database schema up to date. */
export default function setup() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST is not set. Copy .env.example to .env (see README).");
  execSync("pnpm exec prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}
