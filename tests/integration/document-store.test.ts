import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { AccessDeniedError } from "@/security/access";
import { createAcquisition } from "@/modules/acquisitions/service";
import { deleteDocument, getDocumentDeletion } from "@/modules/documents/delete";
import { getAccessLog, logDocumentView, openOriginal } from "@/modules/documents/originals";
import { uploadDocument } from "@/modules/documents/service";
import { encryptExistingFiles, readStoredFile, sha256, storageStatus, storeFile } from "@/modules/documents/storage";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { approveFact } from "@/modules/knowledge-base/review";
import { addMember } from "@/modules/team/service";
import { resetDatabase } from "../support/fixtures";

/** Safe storage part 1 (decision D-33): encrypted files, opening originals, the access log, deleting one document. */
const pack = new Uint8Array(readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/03-financial-pack.xlsx")));
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
let folder: string;
let storage: string;
let keyPath: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  folder = await mkdtemp(path.join(os.tmpdir(), "a2ik-store-"));
  storage = path.join(folder, "storage");
  keyPath = path.join(folder, "key", "document-key.txt");
  vi.stubEnv("A2IK_STORAGE_DIR", storage);
  vi.stubEnv("A2IK_KEY_FILE", keyPath);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});
afterAll(async () => {
  await db.$disconnect();
});

const upload = async (title = "Financial pack") => (await uploadDocument(users.im.id, acquisitionId, { title, fileName: "03 financial pack.xlsx", data: pack })).version;

describe("stored files", () => {
  it("an upload is unreadable on disk, and opens again with the key", async () => {
    const version = await upload();
    const files = await readdir(storage);
    expect(files).toEqual([`${version.sha256}.xlsx.enc`]);
    const onDisk = await readFile(path.join(storage, files[0]));
    expect(onDisk.subarray(0, 2).toString()).not.toBe("PK"); // how every readable .xlsx file starts
    expect(sha256(await readStoredFile(version.storagePath))).toBe(version.sha256);
  });

  it("files stored before encryption are converted once; one that no longer matches its fingerprint is left alone", async () => {
    await mkdir(storage, { recursive: true });
    const good = `${sha256(pack)}.xlsx`;
    const altered = `${"0".repeat(64)}.pdf`;
    await writeFile(path.join(storage, good), pack);
    await writeFile(path.join(storage, altered), "changed");
    expect(await encryptExistingFiles()).toEqual({ converted: 1, skipped: [altered], keyCreated: true });
    expect((await readdir(storage)).sort()).toEqual([altered, `${good}.enc`].sort());
    expect(Buffer.from(pack).equals(await readStoredFile(good))).toBe(true);
    expect(await encryptExistingFiles()).toEqual({ converted: 0, skipped: [altered], keyCreated: false });
    expect(await storageStatus()).toEqual({ encrypted: 1, readable: 1, problem: null });
  });

  it("a missing key is never replaced by a new one while encrypted documents exist", async () => {
    const version = await upload();
    const key = await readFile(keyPath, "utf8");
    await rm(keyPath);
    await expect(readStoredFile(version.storagePath)).rejects.toThrow("key is missing");
    await expect(storeFile(new Uint8Array([1]), "pdf")).rejects.toThrow("key is missing");
    await expect(encryptExistingFiles()).rejects.toThrow("key is missing");
    expect((await storageStatus()).problem).toContain("key is missing");
    await writeFile(keyPath, key); // putting the copy back is enough
    await expect(readStoredFile(version.storagePath)).resolves.toBeInstanceOf(Buffer);
  });
});

describe("opening documents", () => {
  it("gives the original to someone allowed to see it, and logs each opening once", async () => {
    const version = await upload();
    const original = await openOriginal(users.im.id, acquisitionId, version.id);
    expect(Buffer.from(pack).equals(original!.file)).toBe(true);
    await logDocumentView(users.im.id, acquisitionId, { id: version.id, title: "Financial pack" });
    await logDocumentView(users.im.id, acquisitionId, { id: version.id, title: "Financial pack" }); // the page reloading
    const log = await getAccessLog(users.im.id, acquisitionId);
    expect(log.map((e) => [e.who, e.title, e.what])).toEqual([
      ["Test im", "Financial pack", "Read the text"],
      ["Test im", "Financial pack", "Opened the original file"],
    ]);
  });

  it("someone without access learns nothing, and nothing is logged", async () => {
    const version = await upload(); // documents start as Controlled, which viewers can't see
    await addMember(users.im.id, acquisitionId, users.lead.id, "VIEWER");
    expect(await openOriginal(users.lead.id, acquisitionId, version.id)).toBeNull();
    expect(await openOriginal(users.lead.id, acquisitionId, "no-such-document")).toBeNull();
    await expect(openOriginal(users.outsider.id, acquisitionId, version.id)).rejects.toThrow(AccessDeniedError);
    await expect(getAccessLog(users.lead.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
    expect(await getAccessLog(users.im.id, acquisitionId)).toEqual([]);
  });
});

describe("deleting one document", () => {
  it("removes the file and the facts resting on it, reopens answers they supported, and keeps a record", async () => {
    const version = await upload();
    await runExtraction(users.im.id, acquisitionId, version.id);
    const fact = await db.fact.findFirstOrThrow({ where: { acquisitionId, fieldKey: "revenue", status: "PROPOSED" } });
    await approveFact(users.im.id, acquisitionId, fact.id);
    await db.comment.create({ data: { acquisitionId, entityType: "Fact", entityId: fact.id, authorId: users.im.id, body: "Checked" } });
    const question = await db.ddQuestion.create({
      data: { acquisitionId, workstream: "WS02", libraryKey: "WS02-01", text: "Is revenue growing?", priority: "HIGH", status: "ACCEPTED", answer: "Yes", supportingFacts: { connect: { id: fact.id } } },
    });
    const activity = await db.activity.create({
      data: { acquisitionId, ref: "A-001", title: "Follow up", workstream: "WS02", phase: "PRE_CLOSE", startDay: 0, durationDays: 5, priority: "HIGH", successCriteria: "Done", origin: "GENERATED", sourceType: "RISK", sourceId: fact.id },
    });
    const other = await db.document.create({ data: { acquisitionId, title: "Other" } });

    const warning = (await getDocumentDeletion(users.im.id, acquisitionId, version.id))!;
    const facts = warning.groups.find((g) => g.label === "Facts")!;
    expect(facts.rows.length).toBe(await db.fact.count({ where: { acquisitionId } }));
    expect(facts.rows.filter((r) => r.approved)).toHaveLength(1);

    await expect(deleteDocument(users.im.id, acquisitionId, version.id, "Wrong title")).rejects.toThrow("nothing was deleted");
    expect(await db.document.count({ where: { acquisitionId } })).toBe(2);

    await deleteDocument(users.im.id, acquisitionId, version.id, "Financial pack");
    expect(await db.document.findMany({ where: { acquisitionId }, select: { id: true } })).toEqual([{ id: other.id }]);
    expect(await db.fact.count({ where: { acquisitionId } })).toBe(0);
    expect(await db.comment.count({ where: { acquisitionId } })).toBe(0);
    expect(await readdir(storage)).toEqual([]);
    expect((await db.ddQuestion.findUniqueOrThrow({ where: { id: question.id } })).status).toBe("ANSWERED");
    expect((await db.activity.findUniqueOrThrow({ where: { id: activity.id } })).sourceNoLongerApplies).toBe(true);
    const event = await db.auditEvent.findFirstOrThrow({ where: { acquisitionId, action: "document.deleted" } });
    expect(event.before).toMatchObject({ title: "Financial pack", approvedRecordsDeleted: 1, answersReopened: 1 });
  });

  it("keeps a risk that also cites another document, but not a calculated fact that has lost an input", async () => {
    const version = await upload();
    const chunk = await db.documentChunk.findFirstOrThrow({ where: { versionId: version.id } });
    const { version: v2 } = await uploadDocument(users.im.id, acquisitionId, {
      title: "Question list", fileName: "qa.pdf", data: new Uint8Array(readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf"))),
    });
    const chunk2 = await db.documentChunk.findFirstOrThrow({ where: { versionId: v2.id } });
    const risk = (title: string, chunks: string[]) =>
      db.risk.create({
        data: {
          acquisitionId, title, workstream: "WS02", description: "d", consequence: "c", likelihood: 3, urgency: 3, confidence: "HIGH", mitigation: "m", status: "APPROVED",
          citations: { create: chunks.map((chunkId) => ({ chunkId, quote: "q", quoteVerified: true })) },
        },
      });
    const both = await risk("Cites both", [chunk.id, chunk2.id]);
    await risk("Cites the pack only", [chunk.id]);
    const uncited = await risk("Written by the team", []);
    await db.fact.create({
      data: { acquisitionId, fieldKey: "ebitda_margin_pct", valueText: "18%", status: "APPROVED", calculation: { formula: "a / b" }, evidence: { create: [chunk.id, chunk2.id].map((chunkId) => ({ chunkId, quote: "q", quoteVerified: true })) } },
    });
    await deleteDocument(users.im.id, acquisitionId, version.id, "Financial pack");
    expect((await db.risk.findMany({ where: { acquisitionId } })).map((r) => r.id).sort()).toEqual([both.id, uncited.id].sort());
    expect(await db.citation.count({ where: { riskId: both.id } })).toBe(1);
    expect(await db.fact.count({ where: { acquisitionId } })).toBe(0);
  });

  it("is refused for people who can't edit, and a file another acquisition uses is kept", async () => {
    const version = await upload();
    const second = (await createAcquisition(users.im.id, { codeName: "Project Birch", sector: "Payments", country: "GB", currency: "GBP" })).id;
    const twin = (await uploadDocument(users.im.id, second, { title: "Same file", fileName: "x.xlsx", data: pack })).version;
    await addMember(users.im.id, acquisitionId, users.lead.id, "FUNCTIONAL_LEAD");
    await expect(deleteDocument(users.lead.id, acquisitionId, version.id, "Financial pack")).rejects.toThrow(AccessDeniedError);
    await expect(deleteDocument(users.im.id, second, version.id, "Financial pack")).rejects.toThrow("no longer exists");
    await deleteDocument(users.im.id, acquisitionId, version.id, "Financial pack");
    await expect(readStoredFile(twin.storagePath)).resolves.toBeInstanceOf(Buffer);
  });
});
