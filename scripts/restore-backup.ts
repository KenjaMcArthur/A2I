/**
 * Put a backup back into a new, empty A2IK, for example on a new PC (decision D-33).
 *
 *   pnpm backup:restore "E:\\A2IK backups\\A2IK-backup-2026-12-30-143105-ab12"
 *
 * Before this: run pnpm setup, and put your copy of the document key in .a2ik\\document-key.txt in your user folder.
 * It refuses if A2IK already holds an acquisition, and tests the backup before it changes anything.
 */
import "dotenv/config";
import { execSync } from "node:child_process";
import path from "node:path";
import { restoreBackup } from "../src/modules/backup/backup";

async function main() {
  const folder = process.argv[2];
  if (!folder) throw new Error("Give the backup's folder, in quotes.");
  const manifest = await restoreBackup(process.env.DATABASE_URL!, path.resolve(folder));
  // A backup from an older version of A2IK may need newer tables.
  execSync("pnpm exec prisma migrate deploy", { stdio: "inherit" });
  console.log(`Restored ${manifest.rows.Acquisition ?? 0} acquisitions and ${manifest.files.length} documents from the backup of ${manifest.madeAt.slice(0, 10)}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
