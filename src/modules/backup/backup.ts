import { randomBytes } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { z } from "zod";
import { sha256, storageDir } from "@/modules/documents/storage";
import { decrypt, encrypt, readKey, VaultError } from "@/modules/documents/vault";
import { dumpDatabase, restoreDatabase } from "./postgres-tools";
import { backupDate, backupFolder, backupName, BackupError, backupsToRemove, keepDays } from "./settings";

/**
 * Backups of everything A2IK holds (decision D-33 part 2). One backup is a folder with three things, all locked with
 * the document key: the database, a copy of every stored document, and a list of what should be there.
 * The key itself is never in a backup: anyone who found the USB drive could then open it.
 */
const DUMP = "database.dump";
const MANIFEST = "manifest.json";
const FILES = "files";
const STORED = /^[a-f0-9]{64}\.[a-z]+$/;

const manifestSchema = z.object({
  madeAt: z.string(),
  dumpSha256: z.string(),
  /** Rows in every table, counted at the same moment the database was copied. */
  rows: z.record(z.string(), z.number()),
  files: z.array(z.string().regex(STORED)),
  /** Documents whose stored file was already missing when the backup was made. */
  missing: z.array(z.string()),
});
export type Manifest = z.infer<typeof manifestSchema>;

/** Work with one database connection and always close it. */
async function connected<T>(databaseUrl: string, work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

async function countRows(client: Client): Promise<Record<string, number>> {
  const { rows: tables } = await client.query<{ name: string }>(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
  );
  const counts: Record<string, number> = {};
  for (const { name } of tables) {
    const { rows } = await client.query<{ n: string }>(`SELECT count(*) AS n FROM public.${client.escapeIdentifier(name)}`);
    counts[name] = Number(rows[0].n);
  }
  return counts;
}

/** Every stored file the database points at: documents, and deck templates (a table that older backups don't have). */
async function storedFiles(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ templates: boolean }>(`SELECT to_regclass('public."DeckTemplate"') IS NOT NULL AS templates`);
  const templates = rows[0].templates ? 'UNION SELECT "storagePath" FROM public."DeckTemplate"' : "";
  return (await client.query<{ path: string }>(`SELECT DISTINCT "storagePath" AS path FROM public."DocumentVersion" ${templates} ORDER BY 1`)).rows.map((r) => r.path);
}

/** Make a backup, prove it restores, and only then remove old ones. Returns what was backed up. */
export async function makeBackup(databaseUrl: string, now = new Date()) {
  const key = await readKey();
  const { folder } = backupFolder();
  const name = backupName(now, randomBytes(2).toString("hex"));
  const working = path.join(/*turbopackIgnore: true*/ folder, `${name}.partial`);
  try {
    await mkdir(path.join(working, FILES), { recursive: true });
  } catch {
    throw new BackupError(`The backup folder can't be used: ${folder}. If it is on a USB drive, check that the drive is plugged in.`);
  }
  try {
    const manifest = await copyEverything(databaseUrl, working, key, now);
    await writeFile(path.join(working, `${MANIFEST}.enc`), encrypt(Buffer.from(JSON.stringify(manifest)), key, MANIFEST));
    await checkBackup(databaseUrl, working);
    await rename(working, path.join(folder, name));
    return { name, folder, manifest, removed: await removeOldBackups(now) };
  } catch (e) {
    await rm(working, { recursive: true, force: true });
    if (e instanceof BackupError || e instanceof VaultError) throw e;
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOSPC") throw new BackupError(`There isn't enough space for a backup in ${folder}.`);
    throw e;
  }
}

async function copyEverything(databaseUrl: string, working: string, key: Buffer, now: Date): Promise<Manifest> {
  // One read-only snapshot for the copy, the counts and the file list, so they agree even if someone is working.
  const { dump, rows, wanted } = await connected(databaseUrl, async (client) => {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const snapshot = (await client.query<{ id: string }>("SELECT pg_export_snapshot() AS id")).rows[0].id;
    const result = { dump: await dumpDatabase(databaseUrl, snapshot), rows: await countRows(client), wanted: await storedFiles(client) };
    await client.query("COMMIT");
    return result;
  });
  await writeFile(path.join(working, `${DUMP}.enc`), encrypt(dump, key, DUMP));

  const files: string[] = [];
  const missing: string[] = [];
  for (const file of wanted) {
    try {
      // Stored documents are already encrypted, so they are copied as they are.
      await copyFile(path.join(/*turbopackIgnore: true*/ storageDir(), `${file}.enc`), path.join(working, FILES, `${file}.enc`));
      files.push(file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      missing.push(file);
    }
  }
  return { madeAt: now.toISOString(), dumpSha256: sha256(dump), rows, files, missing };
}

async function open(folder: string, name: string, key: Buffer): Promise<Buffer> {
  let file: Buffer;
  try {
    file = await readFile(path.join(/*turbopackIgnore: true*/ folder, `${name}.enc`));
  } catch {
    throw new BackupError(`This backup is incomplete: ${name} is missing.`);
  }
  return decrypt(file, key, name);
}

/** Read a backup's list and database copy, and check every document in it opens and matches its fingerprint. */
async function readBackup(folder: string) {
  const key = await readKey();
  const manifest = manifestSchema.parse(JSON.parse((await open(folder, MANIFEST, key)).toString("utf8")));
  const dump = await open(folder, DUMP, key);
  if (sha256(dump) !== manifest.dumpSha256) throw new BackupError("The database copy in this backup is damaged.");
  for (const file of manifest.files) {
    if (sha256(await open(path.join(folder, FILES), file, key)) !== file.split(".")[0]) throw new BackupError("A document in this backup is damaged.");
  }
  return { manifest, dump };
}

/**
 * The restore test: load the database copy into a temporary database, compare every table's row count and the list
 * of documents, then remove the temporary database. The working database is not touched.
 */
export async function checkBackup(databaseUrl: string, folder: string): Promise<Manifest> {
  const { manifest, dump } = await readBackup(folder);
  const temporary = `a2ik_restore_test_${randomBytes(4).toString("hex")}`;
  const temporaryUrl = new URL(databaseUrl);
  temporaryUrl.pathname = `/${temporary}`;
  await connected(databaseUrl, (c) => c.query(`CREATE DATABASE ${temporary}`));
  try {
    await restoreDatabase(temporaryUrl.href, dump);
    await connected(temporaryUrl.href, async (client) => {
      const rows = await countRows(client);
      const tables = new Set([...Object.keys(rows), ...Object.keys(manifest.rows)]);
      for (const table of tables) {
        if (rows[table] !== manifest.rows[table]) throw new BackupError(`The restore test failed: ${table} has ${rows[table] ?? 0} records instead of ${manifest.rows[table] ?? 0}.`);
      }
      const listed = new Set([...manifest.files, ...manifest.missing]);
      if ((await storedFiles(client)).some((f) => !listed.has(f))) throw new BackupError("The restore test failed: a document is missing from the backup.");
    });
  } finally {
    await connected(databaseUrl, (c) => c.query(`DROP DATABASE IF EXISTS ${temporary} WITH (FORCE)`));
  }
  return manifest;
}

/** Finished backups in the backup folder, newest first. An unplugged drive simply shows none. */
export async function listBackups(): Promise<{ name: string; at: Date }[]> {
  let names: string[];
  try {
    names = await readdir(/*turbopackIgnore: true*/ backupFolder().folder);
  } catch (e) {
    if (e instanceof BackupError) throw e;
    return [];
  }
  return names
    .flatMap((name) => {
      const at = backupDate(name);
      return at ? [{ name, at }] : [];
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

async function removeOldBackups(now: Date): Promise<string[]> {
  const { folder } = backupFolder();
  const old = backupsToRemove((await listBackups()).map((b) => b.name), now, keepDays());
  for (const name of old) await rm(path.join(/*turbopackIgnore: true*/ folder, name), { recursive: true, force: true });
  return old;
}

/**
 * Put a backup back, for a new PC or after a disk failure (scripts/restore-backup.ts). Refused if A2IK already holds
 * an acquisition, so it can never overwrite work. The backup must pass its restore test first.
 */
export async function restoreBackup(databaseUrl: string, folder: string): Promise<Manifest> {
  await connected(databaseUrl, async (client) => {
    const { rows } = await client.query<{ n: string }>('SELECT count(*) AS n FROM public."Acquisition"');
    if (Number(rows[0].n) > 0) throw new BackupError("A2IK already holds acquisitions, so nothing was restored. Restore only into a new, empty A2IK.");
  });
  const manifest = await checkBackup(databaseUrl, folder);
  const { dump } = await readBackup(folder);
  // Documents first: if anything fails after this, the database is still the empty one.
  await mkdir(/*turbopackIgnore: true*/ storageDir(), { recursive: true });
  for (const file of manifest.files) await copyFile(path.join(/*turbopackIgnore: true*/ folder, FILES, `${file}.enc`), path.join(/*turbopackIgnore: true*/ storageDir(), `${file}.enc`));
  await connected(databaseUrl, (c) => c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"));
  await restoreDatabase(databaseUrl, dump);
  return manifest;
}
