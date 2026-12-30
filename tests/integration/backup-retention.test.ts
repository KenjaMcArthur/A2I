import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { AccessDeniedError } from "@/security/access";
import { RetentionError, setDeletionLock, setReviewDate } from "@/modules/acquisitions/retention";
import { createAcquisition, deleteAcquisition } from "@/modules/acquisitions/service";
import { checkBackup, listBackups, makeBackup, restoreBackup } from "@/modules/backup/backup";
import { backUpNow, testLatestBackup } from "@/modules/backup/service";
import { DAY_MS, backupName } from "@/modules/backup/settings";
import { getMyActions } from "@/modules/collaboration/service";
import { deleteDocument } from "@/modules/documents/delete";
import { uploadDocument } from "@/modules/documents/service";
import { readStoredFile } from "@/modules/documents/storage";
import { getDecisionRegister } from "@/modules/governance/register";
import { addMember } from "@/modules/team/service";
import { uploadTemplate } from "@/modules/presentation/theme-service";
import { resetDatabase } from "../support/fixtures";
import { sampleTemplate } from "../support/sample-template";

/** Safe storage part 2 (decision D-33): backups that are proved to restore, review dates and the deletion block. */
const pack = new Uint8Array(readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/03-financial-pack.xlsx")));
const databaseUrl = process.env.DATABASE_URL!;
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
let versionId: string;
let storagePath: string;
let folder: string;
let backups: string;

beforeEach(async () => {
  users = await resetDatabase();
  folder = await mkdtemp(path.join(os.tmpdir(), "a2ik-backup-"));
  backups = path.join(folder, "backups");
  vi.stubEnv("A2IK_STORAGE_DIR", path.join(folder, "storage"));
  vi.stubEnv("A2IK_KEY_FILE", path.join(folder, "key", "document-key.txt"));
  vi.stubEnv("A2IK_BACKUP_FOLDER", backups);
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  ({ id: versionId, storagePath } = (await uploadDocument(users.im.id, acquisitionId, { title: "Financial pack", fileName: "03 financial pack.xlsx", data: pack })).version);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});
afterAll(async () => {
  await db.$disconnect();
});

async function query(url: string, sql: string) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}

describe("backups", () => {
  it("a backup is unreadable without the key, restores into an empty A2IK, and that one can be backed up too", async () => {
    const { name, manifest } = await makeBackup(databaseUrl);
    expect(manifest).toMatchObject({ files: [storagePath], missing: [] });
    expect(manifest.rows).toMatchObject({ Acquisition: 1, Document: 1 });
    expect(await readdir(backups)).toEqual([name]); // no half-made folder left behind
    const backup = path.join(backups, name);
    expect((await readFile(path.join(backup, "database.dump.enc"))).includes("Project Atlas")).toBe(false);
    expect((await query(databaseUrl, "SELECT datname FROM pg_database WHERE datname LIKE 'a2ik_restore_test_%'"))).toEqual([]);

    // Refused where there is already work.
    await expect(restoreBackup(databaseUrl, backup)).rejects.toThrow("already holds acquisitions");

    const target = `a2ik_new_pc_${randomBytes(4).toString("hex")}`;
    const targetUrl = new URL(databaseUrl);
    targetUrl.pathname = `/${target}`;
    await query(databaseUrl, `CREATE DATABASE ${target}`);
    try {
      await query(targetUrl.href, 'CREATE TABLE "Acquisition" (id text)'); // stands in for a new, empty A2IK
      vi.stubEnv("A2IK_STORAGE_DIR", path.join(folder, "new-pc-storage"));
      await restoreBackup(targetUrl.href, backup);
      expect(await query(targetUrl.href, 'SELECT "codeName" FROM "Acquisition"')).toEqual([{ codeName: "Project Atlas" }]);
      expect(Buffer.from(pack).equals(await readStoredFile(storagePath))).toBe(true);
      expect((await makeBackup(targetUrl.href)).manifest.rows).toEqual(manifest.rows);
    } finally {
      await query(databaseUrl, `DROP DATABASE ${target} WITH (FORCE)`);
    }
  });

  it("includes deck templates, and still works on a database from before they existed", async () => {
    const { id } = await uploadTemplate(users.im.id, acquisitionId, "Northbridge.potx", await sampleTemplate(), true);
    const template = (await db.deckTemplate.findUniqueOrThrow({ where: { id } })).storagePath;
    const { name, manifest } = await makeBackup(databaseUrl);
    expect(manifest.files).toEqual([storagePath, template].sort());
    expect(manifest.missing).toEqual([]);

    const old = `a2ik_old_${randomBytes(4).toString("hex")}`;
    const oldUrl = new URL(databaseUrl);
    oldUrl.pathname = `/${old}`;
    await query(databaseUrl, `CREATE DATABASE ${old}`);
    try {
      await query(oldUrl.href, 'CREATE TABLE "Acquisition" (id text)');
      await restoreBackup(oldUrl.href, path.join(backups, name));
      await query(oldUrl.href, 'DROP TABLE "DeckTheme", "DeckTemplate"');
      expect((await makeBackup(oldUrl.href)).manifest.files).toEqual([storagePath]);
    } finally {
      await query(databaseUrl, `DROP DATABASE ${old} WITH (FORCE)`);
    }
  });

  it("a damaged or incomplete backup, or the wrong key, fails the test", async () => {
    const { name } = await makeBackup(databaseUrl);
    const backup = path.join(backups, name);
    const document = path.join(backup, "files", `${storagePath}.enc`);
    const good = await readFile(document);
    const bad = Buffer.from(good);
    bad[bad.length - 1] ^= 1;
    await writeFile(document, bad);
    await expect(checkBackup(databaseUrl, backup)).rejects.toThrow();
    await rm(document);
    await expect(checkBackup(databaseUrl, backup)).rejects.toThrow("incomplete");
    await writeFile(document, good);
    await expect(checkBackup(databaseUrl, backup)).resolves.toBeTruthy();
    await writeFile(process.env.A2IK_KEY_FILE!, randomBytes(32).toString("base64"));
    await expect(checkBackup(databaseUrl, backup)).rejects.toThrow();
  });

  it("a stored file that is already missing is reported, and old backups go after a new one", async () => {
    const old = backupName(new Date(Date.now() - 40 * DAY_MS), "ab12");
    await mkdir(path.join(backups, old), { recursive: true });
    await mkdir(path.join(backups, "Holiday photos"));
    await rm(path.join(folder, "storage", `${storagePath}.enc`));
    const message = await backUpNow(users.im.id);
    expect(message).toContain("1 stored file(s) were already missing");
    expect(message).toContain("1 old backup was removed");
    expect(await listBackups()).toHaveLength(1);
    expect(await readdir(backups)).toContain("Holiday photos");
    expect(await testLatestBackup(users.im.id)).toContain("restores correctly");
    expect((await db.auditEvent.findMany({ where: { entityType: "Backup" }, orderBy: { createdAt: "asc" } })).map((e) => e.action)).toEqual(["backup.created", "backup.tested"]);
  });

  it("only people who manage a deal can make one, and an unusable folder gives a clear message", async () => {
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
    await expect(backUpNow(users.lead.id)).rejects.toThrow(AccessDeniedError);
    await expect(backUpNow(users.outsider.id)).rejects.toThrow(AccessDeniedError);
    await writeFile(path.join(folder, "a-file"), "");
    vi.stubEnv("A2IK_BACKUP_FOLDER", path.join(folder, "a-file", "backups"));
    await expect(backUpNow(users.im.id)).rejects.toThrow("can't be used");
  });
});

describe("keeping and deleting", () => {
  it("a block stops deleting the deal and its documents until it is lifted, and both are in the register", async () => {
    await expect(setDeletionLock(users.im.id, acquisitionId, true, " ")).rejects.toThrow("Give a reason");
    await setDeletionLock(users.im.id, acquisitionId, true, "Dispute with the seller");
    await expect(deleteAcquisition(users.im.id, acquisitionId, "Project Atlas")).rejects.toThrow(RetentionError);
    await expect(deleteDocument(users.im.id, acquisitionId, versionId, "Financial pack")).rejects.toThrow("Dispute with the seller");
    await expect(readStoredFile(storagePath)).resolves.toBeInstanceOf(Buffer);

    await setDeletionLock(users.im.id, acquisitionId, false, "Settled");
    const register = JSON.stringify(await getDecisionRegister(users.im.id, acquisitionId));
    expect(register).toContain("Dispute with the seller");
    expect(register).toContain("Settled");
    await deleteAcquisition(users.im.id, acquisitionId, "Project Atlas");
    expect(await db.acquisition.count()).toBe(0);
  });

  it("only an Integration Manager or Portfolio Director can change the block or the date", async () => {
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
    for (const id of [users.lead.id, users.outsider.id]) {
      await expect(setDeletionLock(id, acquisitionId, true, "Because")).rejects.toThrow(AccessDeniedError);
      await expect(setReviewDate(id, acquisitionId, "2030-01-01")).rejects.toThrow(AccessDeniedError);
    }
  });

  it("My actions asks when the review date arrives, for an archived deal too, until someone decides", async () => {
    const asks = async (id: string) => (await getMyActions(id)).filter((a) => a.key.startsWith("retention-"));
    expect((await db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId } })).reviewOn).not.toBeNull();
    expect(await asks(users.im.id)).toEqual([]);
    await db.acquisition.update({ where: { id: acquisitionId }, data: { reviewOn: new Date(Date.now() - DAY_MS), stage: "ARCHIVED" } });
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
    expect(await asks(users.im.id)).toHaveLength(1);
    expect(await asks(users.lead.id)).toEqual([]);

    await expect(setReviewDate(users.im.id, acquisitionId, "2020-01-01")).rejects.toThrow("after today");
    await expect(setReviewDate(users.im.id, acquisitionId, "soon")).rejects.toThrow("valid date");
    const next = new Date(Date.now() + 90 * DAY_MS).toISOString().slice(0, 10);
    expect(await setReviewDate(users.im.id, acquisitionId, next)).toContain("Kept");
    expect(await asks(users.im.id)).toEqual([]);
    expect(await db.auditEvent.count({ where: { acquisitionId, action: "retention.kept" } })).toBe(1);
  });

  it("My actions asks for a backup after a week without one", async () => {
    const asks = async () => (await getMyActions(users.im.id)).filter((a) => a.key === "backup");
    expect(await asks()).toEqual([]);
    await db.document.updateMany({ data: { createdAt: new Date(Date.now() - 8 * DAY_MS) } });
    expect(await asks()).toHaveLength(1);
    await backUpNow(users.im.id);
    expect(await asks()).toEqual([]);
  });
});
