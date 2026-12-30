import os from "node:os";
import path from "node:path";

/** A problem a person can fix, in plain words. */
export class BackupError extends Error {}

/** Where backups go: A2IK_BACKUP_FOLDER from .env, or "A2IK backups" in the user's folder. */
export function backupFolder(): { folder: string; chosen: boolean } {
  const chosen = process.env.A2IK_BACKUP_FOLDER?.trim();
  if (!chosen) return { folder: path.join(/*turbopackIgnore: true*/ os.homedir(), "A2IK backups"), chosen: false };
  if (!path.isAbsolute(chosen)) throw new BackupError("A2IK_BACKUP_FOLDER in .env must be a full path, for example E:\\A2IK backups.");
  return { folder: chosen, chosen: true };
}

const DEFAULT_KEEP_DAYS = 30;

/** How long old backups are kept: A2IK_BACKUP_KEEP_DAYS from .env, or 30 days. The newest one is always kept. */
export function keepDays(): number {
  const text = process.env.A2IK_BACKUP_KEEP_DAYS?.trim();
  if (!text) return DEFAULT_KEEP_DAYS;
  const days = Number(text);
  if (!Number.isInteger(days) || days < 1) throw new BackupError("A2IK_BACKUP_KEEP_DAYS in .env must be a whole number of days, 1 or more.");
  return days;
}

export const REMIND_AFTER_DAYS = 7;
export const DAY_MS = 86_400_000;

const two = (n: number) => String(n).padStart(2, "0");

/** A backup's folder name holds the time it was made (UTC), so it can be sorted and dated without opening it. */
export function backupName(at: Date, suffix: string): string {
  return `A2IK-backup-${at.getUTCFullYear()}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}-${two(at.getUTCHours())}${two(at.getUTCMinutes())}${two(at.getUTCSeconds())}-${suffix}`;
}

const NAME = /^A2IK-backup-(\d{4})-(\d\d)-(\d\d)-(\d\d)(\d\d)(\d\d)-[0-9a-f]{4}$/;

/** When a backup was made, or null if this isn't the name of one of A2IK's finished backups. */
export function backupDate(name: string): Date | null {
  const m = name.match(NAME);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
}

/** Pure: which backups are old enough to remove. Never the newest, and never anything A2IK didn't name. */
export function backupsToRemove(names: string[], now: Date, days: number): string[] {
  const dated = names.flatMap((name) => {
    const at = backupDate(name);
    return at ? [{ name, at }] : [];
  });
  dated.sort((a, b) => b.at.getTime() - a.at.getTime());
  return dated.slice(1).filter((b) => now.getTime() - b.at.getTime() > days * DAY_MS).map((b) => b.name);
}

/** Pure: the reminder's words, or null if none is due. With no backup yet, the days count from the first document. */
export function backupReminder(last: Date | null, firstDocument: Date | null, now: Date): string | null {
  if (!firstDocument) return null; // nothing to lose yet
  const days = Math.floor((now.getTime() - (last ?? firstDocument).getTime()) / DAY_MS);
  if (days < REMIND_AFTER_DAYS) return null;
  return last ? `Back up A2IK: the last backup was ${days} days ago` : "Back up A2IK: there is no backup yet";
}
