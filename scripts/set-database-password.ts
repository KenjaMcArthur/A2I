/**
 * Give the local database a password of its own (decision D-33), replacing the one printed in .env.example.
 * The Start A2IK icon runs this; it does nothing once the password has been changed.
 *
 *   pnpm db:password
 *
 * It writes the new password to .env (never to the screen) and tells PostgreSQL about it.
 */
import { randomBytes } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { DEFAULT_PASSWORD, withNewPassword } from "../src/lib/database-password";

const ENV = path.join(process.cwd(), ".env");
const urlIn = (env: string) => env.match(/^DATABASE_URL="?([^"\r\n]+)"?/m)?.[1];

async function main() {
  const before = readFileSync(ENV, "utf8");
  const oldUrl = urlIn(before);
  if (!oldUrl || !oldUrl.includes(`:${DEFAULT_PASSWORD}@localhost`)) {
    console.log("The database already has its own password.");
    return;
  }
  const password = randomBytes(24).toString("base64url"); // letters, digits, - and _ only, so it is safe in an address
  const after = withNewPassword(before, password);

  // Save the new .env beside the old one first, so the new password can't be lost if something stops halfway.
  const next = `${ENV}.new`;
  writeFileSync(next, after, { mode: 0o600 });
  const client = new Client({ connectionString: oldUrl });
  try {
    await client.connect();
    await client.query(`ALTER ROLE ${client.escapeIdentifier(client.user!)} WITH PASSWORD ${client.escapeLiteral(password)}`);
  } catch (e) {
    rmSync(next, { force: true });
    throw e;
  } finally {
    await client.end().catch(() => {});
  }
  renameSync(next, ENV);

  const check = new Client({ connectionString: urlIn(after) });
  await check.connect();
  await check.end();
  console.log("The database now has its own password, saved in .env.");
}

main().catch((e) => {
  console.error(`The database password wasn't changed: ${e instanceof Error ? e.message : "unknown error"}`);
  process.exit(1);
});
