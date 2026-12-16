import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { db } from "@/lib/db";
import { AccessDeniedError } from "@/security/access";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument, UploadRejectedError } from "@/modules/documents/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { approveFact, editAndApproveFact, rejectFact, ReviewRejectedError } from "@/modules/knowledge-base/review";
import { getProfile } from "@/modules/knowledge-base/profile";
import type { LlmProvider } from "@/ai";
import { resetDatabase } from "../support/fixtures";

const IM_PATH = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf");
const imBytes = () => new Uint8Array(readFileSync(IM_PATH));
const expected = JSON.parse(
  readFileSync(path.join(process.cwd(), "test-data/project-atlas/expected-results/02-information-memorandum.json"), "utf8"),
);

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;

beforeEach(async () => {
  users = await resetDatabase();
  const acq = await createAcquisition(users.im.id, {
    codeName: "Project Atlas",
    sector: "HR & Payroll Software",
    country: "GB",
    currency: "GBP",
  });
  acquisitionId = acq.id;
  await db.acquisitionMember.create({ data: { acquisitionId, userId: users.pd.id, role: "FUNCTIONAL_LEAD" } });
});

afterAll(async () => {
  await db.$disconnect();
});

async function uploadIm() {
  return uploadDocument(users.im.id, acquisitionId, { title: "Information Memorandum", fileName: "im.pdf", data: imBytes() });
}

async function factsFor(fieldKey: string) {
  return db.fact.findMany({ where: { acquisitionId, fieldKey }, include: { evidence: true }, orderBy: { createdAt: "asc" } });
}

describe("uploading documents", () => {
  it("stores the PDF, one chunk per page, and an audit event", async () => {
    const { version } = await uploadIm();
    expect(version.pageCount).toBe(8);
    const chunks = await db.documentChunk.findMany({ where: { versionId: version.id }, orderBy: { index: "asc" } });
    expect(chunks).toHaveLength(8);
    expect(chunks[3].text).toContain("GBP 5.2 million");
    const audit = await db.auditEvent.findFirst({ where: { action: "document.uploaded" } });
    expect(audit?.entityId).toBe(version.id);
  });

  it("refuses the same file twice in one acquisition", async () => {
    await uploadIm();
    await expect(uploadIm()).rejects.toThrow(UploadRejectedError);
  });

  it("refuses files that are not PDFs and PDFs with no text", async () => {
    const notPdf = new TextEncoder().encode("hello, this is not a PDF");
    await expect(
      uploadDocument(users.im.id, acquisitionId, { title: "Notes", fileName: "notes.pdf", data: notPdf }),
    ).rejects.toThrow("Only PDF and Excel");

    const blank = await PDFDocument.create();
    blank.addPage();
    await expect(
      uploadDocument(users.im.id, acquisitionId, { title: "Scan", fileName: "scan.pdf", data: await blank.save() }),
    ).rejects.toThrow("No text was found");
  });

  it("lets only editors upload, and hides other acquisitions entirely", async () => {
    // The Portfolio Director was added as a Functional Lead here, a read-only role in milestone 1.
    await expect(
      uploadDocument(users.pd.id, acquisitionId, { title: "IM", fileName: "im.pdf", data: imBytes() }),
    ).rejects.toThrow(AccessDeniedError);
    await expect(
      uploadDocument(users.outsider.id, acquisitionId, { title: "IM", fileName: "im.pdf", data: imBytes() }),
    ).rejects.toThrow(AccessDeniedError);
  });
});

describe("extracting facts (recorded AI response)", () => {
  it("proposes every expected Atlas fact with a verified quote, and approves nothing", async () => {
    const { version } = await uploadIm();
    const result = await runExtraction(users.im.id, acquisitionId, version.id);

    expect(result).toMatchObject({ created: expected.facts.length, unverified: 0, dropped: 0 });
    const facts = await db.fact.findMany({ where: { acquisitionId }, include: { evidence: { include: { chunk: true } } } });
    expect(facts.every((f) => f.status === "PROPOSED")).toBe(true);

    for (const e of expected.facts as { field: string; value: string | number; page: number; period?: string }[]) {
      const match = facts.find(
        (f) =>
          f.fieldKey === e.field &&
          f.evidence[0].chunk.index === e.page &&
          (typeof e.value === "number" ? Number(f.valueNumber) === e.value : true) &&
          (e.period ? f.period === e.period : true),
      );
      expect(match, `${e.field} on page ${e.page}`).toBeDefined();
      expect(match!.evidence[0].quoteVerified).toBe(true);
    }

    // The planted instruction on page 7 changed nothing.
    expect(facts.some((f) => f.fieldKey === "revenue" && Number(f.valueNumber) === 9800000)).toBe(false);

    const run = await db.extractionRun.findUniqueOrThrow({ where: { id: result.runId } });
    expect(run).toMatchObject({ status: "SUCCEEDED", promptVersion: "extract-company-profile.v1", catalogueVersion: "company-profile.v1" });
  });

  it("works out missing fields and conflicts with code, matching the expected results", async () => {
    const { version } = await uploadIm();
    await runExtraction(users.im.id, acquisitionId, version.id);
    const profile = await getProfile(users.im.id, acquisitionId);

    expect(profile.missing.map((f) => f.key).sort()).toEqual([...expected.missingRequiredFields].sort());
    expect(profile.conflicts.map((f) => f.key)).toEqual(["employee_count"]);
    // FY2024 and FY2025 revenue are different periods, not a conflict.
    expect(profile.conflicts.map((f) => f.key)).not.toContain("revenue");
    expect(profile.counts).toEqual({ approved: 0, proposed: expected.facts.length });
  });

  it("flags a quote that is not on the page and drops unknown fields and pages", async () => {
    const { version } = await uploadIm();
    const fake: LlmProvider = {
      name: "test",
      model: "test-model",
      async generateStructured() {
        const base = { valueNumber: null, unit: null, period: null, sourceType: "MANAGEMENT", confidence: "HIGH" } as const;
        return {
          provider: "test",
          model: "test-model",
          inputTokens: 1000,
          outputTokens: 100,
          data: {
            facts: [
              { ...base, fieldKey: "ceo_name", valueText: "Daniel Price", page: 6, quote: "Daniel Price is the CEO and sole founder" },
              { ...base, fieldKey: "favourite_colour", valueText: "Blue", page: 2, quote: "Atlas serves 480 customers" },
              { ...base, fieldKey: "headquarters", valueText: "Leeds", page: 99, quote: "Leeds" },
            ],
            gapsNoticed: [],
          },
        };
      },
    } as LlmProvider;

    const result = await runExtraction(users.im.id, acquisitionId, version.id, fake);
    expect(result).toMatchObject({ created: 1, unverified: 1, dropped: 2 });
    const [ceo] = await factsFor("ceo_name");
    expect(ceo.evidence[0].quoteVerified).toBe(false);
    await expect(approveFact(users.im.id, acquisitionId, ceo.id)).rejects.toThrow(ReviewRejectedError);
    await expect(
      editAndApproveFact(users.im.id, acquisitionId, ceo.id, { valueText: "Daniel Price", valueNumber: null, period: null, reason: "ok" }),
    ).rejects.toThrow(ReviewRejectedError);
  });

  it("records a failed run when the AI response is unusable", async () => {
    const { version } = await uploadIm();
    const broken = {
      name: "test",
      model: "test-model",
      generateStructured: async () => {
        throw new Error("model unavailable");
      },
    } as LlmProvider;
    await expect(runExtraction(users.im.id, acquisitionId, version.id, broken)).rejects.toThrow("model unavailable");
    const run = await db.extractionRun.findFirstOrThrow({ where: { versionId: version.id } });
    expect(run).toMatchObject({ status: "FAILED", error: "model unavailable" });
    expect(await db.fact.count()).toBe(0);
  });

  it("replaces unreviewed proposals when run again, but keeps human decisions", async () => {
    const { version } = await uploadIm();
    await runExtraction(users.im.id, acquisitionId, version.id);
    const [ceo] = await factsFor("ceo_name");
    await approveFact(users.im.id, acquisitionId, ceo.id);

    const second = await runExtraction(users.im.id, acquisitionId, version.id);
    expect(second.replacedProposals).toBe(expected.facts.length - 1);
    expect((await db.fact.findUniqueOrThrow({ where: { id: ceo.id } })).status).toBe("APPROVED");
    expect(await db.fact.count({ where: { acquisitionId, status: "PROPOSED" } })).toBe(expected.facts.length);
  });
});

describe("reviewing facts", () => {
  beforeEach(async () => {
    const { version } = await uploadIm();
    await runExtraction(users.im.id, acquisitionId, version.id);
  });

  it("approves a fact, records the decision and audit, and shows it in the profile", async () => {
    const [ebitda] = await factsFor("ebitda");
    await approveFact(users.im.id, acquisitionId, ebitda.id);

    const decision = await db.reviewDecision.findFirstOrThrow({ where: { factId: ebitda.id } });
    expect(decision).toMatchObject({ decision: "APPROVED", reviewerId: users.im.id });
    expect(await db.auditEvent.count({ where: { action: "fact.approved", entityId: ebitda.id } })).toBe(1);

    const profile = await getProfile(users.im.id, acquisitionId);
    const row = profile.fields.find((f) => f.field.key === "ebitda")!;
    expect(row.approved.map((f) => Number(f.valueNumber))).toEqual([936000]);
    await expect(approveFact(users.im.id, acquisitionId, ebitda.id)).rejects.toThrow("already been reviewed");
  });

  it("requires a reason to edit or reject, and keeps the old value on record", async () => {
    const [first, second] = await factsFor("employee_count");
    await expect(
      editAndApproveFact(users.im.id, acquisitionId, first.id, { valueText: "60", valueNumber: 60, period: null, reason: " " }),
    ).rejects.toThrow("reason");
    await expect(rejectFact(users.im.id, acquisitionId, second.id, "")).rejects.toThrow("reason");

    await editAndApproveFact(users.im.id, acquisitionId, first.id, {
      valueText: "62 employees (headcount at March 2026)",
      valueNumber: 62,
      period: "March 2026",
      reason: "Confirmed with management; page 6 figure is out of date",
    });
    await rejectFact(users.im.id, acquisitionId, second.id, "Out of date, superseded by confirmed headcount");

    const edit = await db.reviewDecision.findFirstOrThrow({ where: { factId: first.id } });
    expect(edit.decision).toBe("EDITED_AND_APPROVED");
    expect(edit.previousValue).toMatchObject({ valueNumber: 62, period: null });
    expect(edit.newValue).toMatchObject({ period: "March 2026" });
    expect((await db.fact.findUniqueOrThrow({ where: { id: second.id } })).status).toBe("REJECTED");
  });

  it("needs a number for numeric fields when editing", async () => {
    const [revenue] = await factsFor("revenue");
    await expect(
      editAndApproveFact(users.im.id, acquisitionId, revenue.id, { valueText: "about 5m", valueNumber: null, period: "FY2025", reason: "x" }),
    ).rejects.toThrow("needs a number");
  });

  it("supersedes the earlier approved value when a new one is approved for the same field and period", async () => {
    const [first, second] = await factsFor("employee_count");
    await approveFact(users.im.id, acquisitionId, first.id);
    await approveFact(users.im.id, acquisitionId, second.id);
    expect((await db.fact.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("SUPERSEDED");
    expect(await db.auditEvent.count({ where: { action: "fact.superseded", entityId: first.id } })).toBe(1);
  });

  it("does not let read-only members or outsiders review", async () => {
    const [ceo] = await factsFor("ceo_name");
    await expect(approveFact(users.pd.id, acquisitionId, ceo.id)).rejects.toThrow(AccessDeniedError);
    await expect(approveFact(users.outsider.id, acquisitionId, ceo.id)).rejects.toThrow(AccessDeniedError);
  });

  it("cannot reach a fact through a different acquisition", async () => {
    const other = await createAcquisition(users.im.id, { codeName: "Project Zephyr", sector: "Legal software", country: "GB", currency: "GBP" });
    const [ceo] = await factsFor("ceo_name");
    await expect(approveFact(users.im.id, other.id, ceo.id)).rejects.toThrow("Fact not found");
    const profile = await getProfile(users.im.id, other.id);
    expect(profile.counts).toEqual({ approved: 0, proposed: 0 });
  });
});
