import path from "node:path";
import { db } from "@/lib/db";
import { AccessDeniedError, EDITOR_ROLES, listAcquisitionsForUser } from "@/security/access";
import { checkBackup, listBackups, makeBackup } from "./backup";
import { backupFolder, BackupError, keepDays } from "./settings";

/**
 * Backups as the Settings page uses them. A backup covers every deal, so it is for people who manage at least one
 * (Integration Manager or Portfolio Director). It gives them nothing to read: it is encrypted and stays on this PC
 * or the drive chosen in .env. Each backup and each test is written to the audit trail.
 */
export async function canBackUp(userId: string): Promise<boolean> {
  return (await listAcquisitionsForUser(userId)).some((a) => EDITOR_ROLES.includes(a.role));
}

// One at a time. Kept on globalThis because Next.js reloads modules during development.
const state = globalThis as unknown as { a2ikBackupRunning?: boolean };

async function alone<T>(actorId: string, work: () => Promise<T>): Promise<T> {
  if (!(await canBackUp(actorId))) throw new AccessDeniedError();
  if (state.a2ikBackupRunning) throw new BackupError("A backup or a backup test is already running. Wait for it to finish.");
  state.a2ikBackupRunning = true;
  try {
    return await work();
  } finally {
    state.a2ikBackupRunning = false;
  }
}

const audit = (actorId: string, action: string, name: string, after: object) => db.auditEvent.create({ data: { actorId, action, entityType: "Backup", entityId: name, after } });

export async function backUpNow(actorId: string): Promise<string> {
  return alone(actorId, async () => {
    const { name, folder, manifest, removed } = await makeBackup(process.env.DATABASE_URL!);
    await audit(actorId, "backup.created", name, { folder, files: manifest.files.length, missing: manifest.missing.length, removed });
    const documents = `${manifest.files.length} ${manifest.files.length === 1 ? "document" : "documents"}`;
    const gaps = manifest.missing.length ? ` ${manifest.missing.length} stored file(s) were already missing and couldn't be included.` : "";
    const old = removed.length ? ` ${removed.length} old ${removed.length === 1 ? "backup was" : "backups were"} removed.` : "";
    return `Backed up the database and ${documents}, and the restore test passed.${gaps}${old}`;
  });
}

/** Test the newest backup again, for example a USB drive that has been in a drawer. */
export async function testLatestBackup(actorId: string): Promise<string> {
  return alone(actorId, async () => {
    const [latest] = await listBackups();
    if (!latest) throw new BackupError("No backup was found. If your backups are on a USB drive, check that it is plugged in.");
    await checkBackup(process.env.DATABASE_URL!, path.join(/*turbopackIgnore: true*/ backupFolder().folder, latest.name));
    await audit(actorId, "backup.tested", latest.name, { passed: true });
    return "The latest backup opens and restores correctly.";
  });
}

export type BackupStatus = { folder: string; chosen: boolean; keepDays: number; last: Date | null; problem: string | null };

export async function backupStatus(): Promise<BackupStatus> {
  const last = await db.auditEvent.findFirst({ where: { action: "backup.created" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  try {
    return { ...backupFolder(), keepDays: keepDays(), last: last?.createdAt ?? null, problem: null };
  } catch (e) {
    if (!(e instanceof BackupError)) throw e;
    return { folder: "", chosen: false, keepDays: 0, last: last?.createdAt ?? null, problem: e.message };
  }
}
