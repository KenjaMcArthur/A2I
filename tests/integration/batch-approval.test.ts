import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FixtureProvider } from "@/ai/fixture";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { getProfile } from "@/modules/knowledge-base/profile";
import { slotKey } from "@/modules/knowledge-base/values";
import { approveFacts, MAX_BATCH, ReviewRejectedError } from "@/modules/knowledge-base/review";
import { proposeAssessment } from "@/modules/assessment/proposals";
import { AssessmentReviewError, approveRecords } from "@/modules/assessment/review";
import { AccessDeniedError } from "@/security/access";
import { resetDatabase } from "../support/fixtures";

/**
 * Routine batch review (PRD): approving ticked records together must keep every rule of a single approval,
 * record each decision under the reviewer's name, and approve nothing if any ticked record is refused.
 */
const docs = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");
const read = (name: string) => new Uint8Array(readFileSync(path.join(docs, name)));

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  await db.acquisitionMember.create({ data: { acquisitionId, userId: users.pd.id, role: "FUNCTIONAL_LEAD" } });
});

afterAll(async () => {
  await db.$disconnect();
});

async function upload(file: string) {
  return (await uploadDocument(users.im.id, acquisitionId, { title: file, fileName: file, data: read(file) })).version;
}

describe("approving ticked facts", () => {
  beforeEach(async () => {
    const v = await upload("02-information-memorandum.pdf");
    await runExtraction(users.im.id, acquisitionId, v.id, new FixtureProvider());
  });

  const proposed = () => db.fact.findMany({ where: { acquisitionId, status: "PROPOSED" }, include: { evidence: true }, orderBy: { createdAt: "asc" } });

  it("approves each fact with its own decision and audit event under the reviewer's name", async () => {
    // The Atlas memorandum contradicts itself on some fields; those are left for a one-at-a-time review.
    const conflicts = new Set((await getProfile(users.im.id, acquisitionId)).fields.flatMap((f) => f.conflictSlots));
    const facts = (await proposed()).filter((f) => !conflicts.has(slotKey(f)));
    expect(facts.length).toBeGreaterThan(5);
    const ids = facts.slice(0, 5).map((f) => f.id);
    expect(await approveFacts(users.im.id, acquisitionId, ids)).toBe(5);
    expect(await db.fact.count({ where: { id: { in: ids }, status: "APPROVED" } })).toBe(5);
    const decisions = await db.reviewDecision.findMany({ where: { factId: { in: ids } } });
    expect(decisions).toHaveLength(5);
    expect(decisions.every((d) => d.reviewerId === users.im.id && d.decision === "APPROVED")).toBe(true);
    expect(await db.auditEvent.count({ where: { action: "fact.approved", entityId: { in: ids }, actorId: users.im.id } })).toBe(5);
  });

  it("refuses the whole batch if one fact has conflicting values, so nothing is approved", async () => {
    const first = (await proposed()).find((f) => f.fieldKey === "company_name")!;
    const ebitda = (await proposed()).find((f) => f.fieldKey === "ebitda")!;
    // A second, different EBITDA for the same period, as another document would give.
    await db.fact.create({
      data: {
        acquisitionId,
        fieldKey: ebitda.fieldKey,
        valueText: "GBP 999,000",
        valueNumber: 999_000,
        unit: ebitda.unit,
        period: ebitda.period,
        sourceType: ebitda.sourceType,
        confidence: ebitda.confidence,
        status: "PROPOSED",
        evidence: { create: { chunkId: ebitda.evidence[0].chunkId, quote: ebitda.evidence[0].quote, quoteVerified: true } },
      },
    });
    await expect(approveFacts(users.im.id, acquisitionId, [first.id, ebitda.id])).rejects.toThrow(/conflicting values/);
    expect(await db.fact.count({ where: { acquisitionId, status: "APPROVED" } })).toBe(0);
  });

  it("refuses a fact whose quote wasn't found, and approves nothing", async () => {
    const a = (await proposed()).find((f) => f.fieldKey === "company_name")!;
    const b = (await proposed()).find((f) => f.fieldKey === "headquarters")!;
    await db.evidence.updateMany({ where: { factId: b.id }, data: { quoteVerified: false } });
    await expect(approveFacts(users.im.id, acquisitionId, [a.id, b.id])).rejects.toBeInstanceOf(ReviewRejectedError);
    expect(await db.fact.count({ where: { acquisitionId, status: "APPROVED" } })).toBe(0);
  });

  it("refuses roles that can't review, empty batches and oversized batches", async () => {
    const [a] = await proposed();
    await expect(approveFacts(users.pd.id, acquisitionId, [a.id])).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(approveFacts(users.outsider.id, acquisitionId, [a.id])).rejects.toThrow();
    await expect(approveFacts(users.im.id, acquisitionId, [])).rejects.toThrow(/Tick at least one/);
    const many = Array.from({ length: MAX_BATCH + 1 }, (_, i) => `fake-${i}`);
    await expect(approveFacts(users.im.id, acquisitionId, many)).rejects.toThrow(/at most/);
    expect(await db.fact.count({ where: { acquisitionId, status: "APPROVED" } })).toBe(0);
  });
});

describe("approving ticked thesis items, findings and risks", () => {
  beforeEach(async () => {
    const thesis = await upload("05-investment-thesis.docx");
    const notes = await upload("06-dd-findings-notes.docx");
    await proposeAssessment(users.im.id, acquisitionId, thesis.id, new FixtureProvider());
    await proposeAssessment(users.im.id, acquisitionId, notes.id, new FixtureProvider());
  });

  it("approves each record as proposed, with an audit event under the reviewer's name", async () => {
    const thesis = await db.thesisItem.findMany({ where: { acquisitionId } });
    const risks = await db.risk.findMany({ where: { acquisitionId } });
    const findings = await db.finding.findMany({ where: { acquisitionId } });
    expect(await approveRecords(users.im.id, acquisitionId, "thesis", thesis.map((t) => t.id))).toBe(thesis.length);
    expect(await approveRecords(users.im.id, acquisitionId, "risk", risks.map((r) => r.id))).toBe(risks.length);
    expect(await approveRecords(users.im.id, acquisitionId, "finding", findings.map((f) => f.id))).toBe(findings.length);
    expect(await db.thesisItem.count({ where: { acquisitionId, status: "APPROVED", reviewedById: users.im.id } })).toBe(thesis.length);
    expect(await db.risk.count({ where: { acquisitionId, status: "APPROVED", reviewedById: users.im.id } })).toBe(risks.length);
    expect(await db.auditEvent.count({ where: { action: "risk.approved", actorId: users.im.id } })).toBe(risks.length);
    // Ratings are kept exactly as proposed.
    const after = await db.risk.findMany({ where: { acquisitionId } });
    expect(after.map((r) => [r.id, r.likelihood, r.urgency])).toEqual(expect.arrayContaining(risks.map((r) => [r.id, r.likelihood, r.urgency])));
  });

  it("refuses the batch if one record was already reviewed or belongs elsewhere, approving nothing", async () => {
    const [a, b] = await db.finding.findMany({ where: { acquisitionId } });
    await approveRecords(users.im.id, acquisitionId, "finding", [b.id]);
    await expect(approveRecords(users.im.id, acquisitionId, "finding", [a.id, b.id])).rejects.toThrow(/already been reviewed/);
    // A risk id given as a finding is not found.
    const risk = await db.risk.findFirstOrThrow({ where: { acquisitionId } });
    await expect(approveRecords(users.im.id, acquisitionId, "finding", [a.id, risk.id])).rejects.toBeInstanceOf(AssessmentReviewError);
    expect((await db.finding.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("PROPOSED");
  });

  it("refuses records with an unverified quote and roles that can't review", async () => {
    const [a] = await db.thesisItem.findMany({ where: { acquisitionId } });
    await expect(approveRecords(users.pd.id, acquisitionId, "thesis", [a.id])).rejects.toBeInstanceOf(AccessDeniedError);
    await db.citation.updateMany({ where: { thesisItemId: a.id }, data: { quoteVerified: false } });
    await expect(approveRecords(users.im.id, acquisitionId, "thesis", [a.id])).rejects.toThrow(/could not be found/);
  });
});
