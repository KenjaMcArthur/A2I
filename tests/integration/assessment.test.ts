import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FixtureProvider } from "@/ai/fixture";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { proposeAssessment, proposeFromAllDocuments } from "@/modules/assessment/proposals";
import { AssessmentReviewError, approveFinding, approveMaturity, approveRisk, approveThesisItem, rejectAssessmentRecord } from "@/modules/assessment/review";
import { loadGateInputs } from "@/modules/planning/gates";
import { acceptAnswer, answerQuestion, assignQuestion, DdError, markNotApplicable, startDueDiligence } from "@/modules/assessment/dd";
import { getAssessment } from "@/modules/assessment/queries";
import { impactsOf } from "@/modules/assessment/scoring";
import { LIBRARY_QUESTIONS } from "@/modules/assessment/library";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { approveFact } from "@/modules/knowledge-base/review";
import { AccessDeniedError } from "@/security/access";
import { resetDatabase } from "../support/fixtures";

const docs = path.join(process.cwd(), "test-data/project-atlas");
const read = (name: string) => new Uint8Array(readFileSync(path.join(docs, "synthetic-documents", name)));
const expectedThesis = JSON.parse(readFileSync(path.join(docs, "expected-results/05-investment-thesis.json"), "utf8"));
const expectedNotes = JSON.parse(readFileSync(path.join(docs, "expected-results/06-dd-findings-notes.json"), "utf8"));
const ai = new FixtureProvider();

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

async function upload(title: string, file: string) {
  return (await uploadDocument(users.im.id, acquisitionId, { title, fileName: file, data: read(file) })).version;
}

describe("proposing assessment records from documents (recorded AI answers)", () => {
  it("proposes the thesis objectives, assumptions and rationale in the answer key, every quote verified", async () => {
    const v = await upload("Investment thesis", "05-investment-thesis.docx");
    const result = await proposeAssessment(users.im.id, acquisitionId, v.id, ai);
    expect(result).toMatchObject({ thesisItems: expectedThesis.thesisItems.length, dropped: 0, unverified: 0 });
    const items = await db.thesisItem.findMany({ where: { acquisitionId }, include: { citations: true } });
    expect(items.every((i) => i.status === "PROPOSED" && i.citations.every((c) => c.quoteVerified))).toBe(true);
    const objectives = items.filter((i) => i.kind === "OBJECTIVE");
    expect(objectives.map((o) => o.successMeasure)).toEqual(expectedThesis.objectiveMeasures);
    const run = await db.extractionRun.findFirstOrThrow({ where: { versionId: v.id } });
    expect(run).toMatchObject({ promptVersion: "propose-assessment.v1", provider: "fixture", status: "SUCCEEDED" });
  });

  it("proposes findings, risks linked to findings, and maturity ratings from the DD notes", async () => {
    const v = await upload("DD notes", "06-dd-findings-notes.docx");
    const result = await proposeAssessment(users.im.id, acquisitionId, v.id, ai);
    expect(result).toMatchObject({ findings: expectedNotes.findings, risks: expectedNotes.risks.length, maturity: 4, unverified: 0, dropped: 0 });
    const linked = await db.risk.count({ where: { acquisitionId, findingId: { not: null } } });
    expect(linked).toBe(expectedNotes.risksLinkedToFindings);
  });

  it("scores the proposed risks with the tested formula, highest first", async () => {
    await proposeAssessment(users.im.id, acquisitionId, (await upload("DD notes", "06-dd-findings-notes.docx")).id, ai);
    const a = await getAssessment(users.im.id, acquisitionId);
    expect(a.risks.map((r) => [r.title, r.score, r.band, r.escalate])).toEqual(expectedNotes.risks.map((r: { title: string; score: number; band: string; escalate: boolean }) => [r.title, r.score, r.band, r.escalate]));
  });

  it("replaces unreviewed proposals when run again, but keeps human decisions", async () => {
    const v = await upload("Investment thesis", "05-investment-thesis.docx");
    await proposeAssessment(users.im.id, acquisitionId, v.id, ai);
    const first = await db.thesisItem.findFirstOrThrow({ where: { acquisitionId, kind: "OBJECTIVE" } });
    await approveThesisItem(users.im.id, acquisitionId, first.id);
    await proposeAssessment(users.im.id, acquisitionId, v.id, ai);
    expect(await db.thesisItem.count({ where: { acquisitionId, status: "SUPERSEDED" } })).toBe(expectedThesis.thesisItems.length - 1);
    expect((await db.thesisItem.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("APPROVED");
  });

  it("proposes from every eligible document and skips ones without a recorded answer", async () => {
    await upload("Investment thesis", "05-investment-thesis.docx");
    await upload("Financial pack", "03-financial-pack.xlsx");
    await upload("Management Q&A", "04-management-qa.docx");
    const result = await proposeFromAllDocuments(users.im.id, acquisitionId, ai);
    expect(result.done).toEqual(["Investment thesis"]);
    expect(result.skipped.map((s) => s.title)).toEqual(["Management Q&A"]); // no recorded assessment answer; spreadsheets aren't sent at all
  });

  it("only lets editors propose", async () => {
    const v = await upload("Investment thesis", "05-investment-thesis.docx");
    await expect(proposeAssessment(users.pd.id, acquisitionId, v.id, ai)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(proposeAssessment(users.outsider.id, acquisitionId, v.id, ai)).rejects.toBeInstanceOf(AccessDeniedError);
  });
});

describe("reviewing assessment records", () => {
  beforeEach(async () => {
    await proposeAssessment(users.im.id, acquisitionId, (await upload("DD notes", "06-dd-findings-notes.docx")).id, ai);
  });

  it("approves a finding and records it in the audit trail", async () => {
    const f = await db.finding.findFirstOrThrow({ where: { acquisitionId } });
    await approveFinding(users.im.id, acquisitionId, f.id);
    expect((await db.finding.findUniqueOrThrow({ where: { id: f.id } })).status).toBe("APPROVED");
    expect(await db.auditEvent.count({ where: { action: "finding.approved", entityId: f.id } })).toBe(1);
    await expect(approveFinding(users.im.id, acquisitionId, f.id)).rejects.toThrow("already been reviewed");
  });

  it("won't approve a record whose quote isn't in the source", async () => {
    const f = await db.finding.findFirstOrThrow({ where: { acquisitionId }, include: { citations: true } });
    await db.citation.update({ where: { id: f.citations[0].id }, data: { quoteVerified: false } });
    await expect(approveFinding(users.im.id, acquisitionId, f.id)).rejects.toBeInstanceOf(AssessmentReviewError);
  });

  it("approves a risk with the reviewer's ratings, re-scored by code, with before and after in the audit", async () => {
    const r = await db.risk.findFirstOrThrow({ where: { acquisitionId, title: { startsWith: "Large customers" } } });
    await approveRisk(users.im.id, acquisitionId, r.id, {
      likelihood: 4,
      urgency: 5,
      impacts: { ...impactsOf(r), financial: 5 },
      mitigation: r.mitigation,
      reason: "ARR of the three contracts is larger than first thought",
    });
    const a = await getAssessment(users.im.id, acquisitionId);
    const scored = a.risks.find((x) => x.id === r.id)!;
    expect([scored.score, scored.band, scored.status]).toEqual([20, "HIGH", "APPROVED"]);
    const event = await db.auditEvent.findFirstOrThrow({ where: { action: "risk.edited_and_approved", entityId: r.id } });
    expect(event.before).toMatchObject({ likelihood: 3 });
    expect(event.after).toMatchObject({ likelihood: 4, score: 20 });
  });

  it("rejects invalid ratings", async () => {
    const r = await db.risk.findFirstOrThrow({ where: { acquisitionId } });
    const none = { financial: null, operational: null, legal: null, technology: null, reputation: null, people: null, strategic: null };
    await expect(approveRisk(users.im.id, acquisitionId, r.id, { likelihood: 3, urgency: 2, impacts: none, mitigation: "x", reason: "y" })).rejects.toThrow("at least one impact");
    await expect(approveRisk(users.im.id, acquisitionId, r.id, { likelihood: 7, urgency: 2, impacts: impactsOf(r), mitigation: "x", reason: "y" })).rejects.toThrow("1 to 5");
  });

  it("needs a person to set the maturity target, and supersedes an earlier approved rating", async () => {
    const m = await db.maturityAssessment.findFirstOrThrow({ where: { acquisitionId, workstream: "WS05" } });
    await expect(approveMaturity(users.im.id, acquisitionId, m.id, { currentLevel: 1, targetLevel: 3, targetReason: " " })).rejects.toThrow("target");
    await approveMaturity(users.im.id, acquisitionId, m.id, { currentLevel: 1, targetLevel: 3, targetReason: "Second-line team needed before the founders leave" });
    const a = await getAssessment(users.im.id, acquisitionId);
    const row = a.maturity.find((x) => x.workstream === "WS05")!;
    expect([row.approved?.currentLevel, row.approved?.targetLevel]).toEqual([1, 3]);
    expect(a.maturity.filter((x) => !x.approved && x.proposals.length === 0)).toHaveLength(12); // 16 functions, 4 rated
  });

  it("rejects with a reason, and only editors can review", async () => {
    const t = await db.risk.findFirstOrThrow({ where: { acquisitionId } });
    await expect(rejectAssessmentRecord(users.pd.id, acquisitionId, "risk", t.id, "no")).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(rejectAssessmentRecord(users.im.id, acquisitionId, "risk", t.id, "")).rejects.toThrow("reason");
    await rejectAssessmentRecord(users.im.id, acquisitionId, "risk", t.id, "Duplicate of another risk");
    expect((await db.risk.findUniqueOrThrow({ where: { id: t.id } })).status).toBe("REJECTED");
  });
});

describe("due diligence questionnaires", () => {
  it("copies the library once, even if started twice", async () => {
    expect(await startDueDiligence(users.im.id, acquisitionId)).toBe(LIBRARY_QUESTIONS.length);
    expect(await startDueDiligence(users.im.id, acquisitionId)).toBe(0);
    const a = await getAssessment(users.im.id, acquisitionId);
    expect(a.ddCompleteness).toMatchObject({ total: LIBRARY_QUESTIONS.length, complete: 0, percent: 0 });
  });

  it("adds only the missing questions to a deal that started with the first library, and keeps its answers", async () => {
    const first = LIBRARY_QUESTIONS.filter((x) => ["WS02", "WS05", "WS07", "WS11"].includes(x.workstream));
    expect(first).toHaveLength(35);
    await db.ddQuestion.createMany({
      data: first.map((x) => ({ acquisitionId, workstream: x.workstream, libraryKey: x.key, text: `Old wording ${x.key}`, priority: x.priority, status: "ACCEPTED" as const, answer: "Kept" })),
    });
    const before = await getAssessment(users.im.id, acquisitionId);
    expect(before.ddMissing).toEqual({ total: 53, critical: 9 });
    expect(before.ddByWorkstream.map((w) => w.workstream)).toEqual(["WS02", "WS05", "WS07", "WS11"]); // no empty rows
    expect((await loadGateInputs(acquisitionId)).ddCriticalOpen).toEqual([]);

    await expect(startDueDiligence(users.pd.id, acquisitionId)).rejects.toBeInstanceOf(AccessDeniedError); // a functional lead here
    expect(await startDueDiligence(users.im.id, acquisitionId)).toBe(53);
    expect(await startDueDiligence(users.im.id, acquisitionId)).toBe(0);

    const after = await getAssessment(users.im.id, acquisitionId);
    expect(after.ddMissing).toEqual({ total: 0, critical: 0 });
    expect(after.ddByWorkstream).toHaveLength(16);
    expect(after.ddCompleteness).toMatchObject({ total: 88, complete: 35, percent: 39, criticalOutstanding: 9 });
    expect(after.questions.find((x) => x.libraryKey === "WS02-01")).toMatchObject({ text: "Old wording WS02-01", answer: "Kept", status: "ACCEPTED" });
    expect((await loadGateInputs(acquisitionId)).ddCriticalOpen).toHaveLength(9); // the plan is blocked until these close
  });

  it("answers with approved facts as evidence, accepts, and updates completeness", async () => {
    await startDueDiligence(users.im.id, acquisitionId);
    const qa = await upload("Management Q&A", "04-management-qa.docx");
    await runExtraction(users.im.id, acquisitionId, qa.id, ai);
    const cert = await db.fact.findFirstOrThrow({ where: { acquisitionId, fieldKey: "security_certification" } });
    const q = await db.ddQuestion.findFirstOrThrow({ where: { acquisitionId, libraryKey: "WS07-01" } });

    await expect(answerQuestion(users.pd.id, acquisitionId, q.id, { answer: "ISO 27001", factIds: [cert.id] })).rejects.toThrow("approved facts");
    await approveFact(users.im.id, acquisitionId, cert.id);
    await answerQuestion(users.pd.id, acquisitionId, q.id, { answer: "Yes: ISO/IEC 27001 since 2021, renewed November 2024.", factIds: [cert.id] });
    await expect(acceptAnswer(users.pd.id, acquisitionId, q.id)).rejects.toBeInstanceOf(AccessDeniedError); // functional leads answer, editors accept
    await acceptAnswer(users.im.id, acquisitionId, q.id);

    const a = await getAssessment(users.im.id, acquisitionId);
    const ws07 = a.ddByWorkstream.find((w) => w.workstream === "WS07")!;
    expect(ws07).toMatchObject({ complete: 1, total: LIBRARY_QUESTIONS.filter((x) => x.workstream === "WS07").length });
    expect(a.questions.find((x) => x.id === q.id)?.supportingFacts.map((f) => f.id)).toEqual([cert.id]);
    await expect(answerQuestion(users.im.id, acquisitionId, q.id, { answer: "changed", factIds: [] })).rejects.toBeInstanceOf(DdError);
  });

  it("assigns owners who are members only, and marks questions not applicable with a reason", async () => {
    await startDueDiligence(users.im.id, acquisitionId);
    const q = await db.ddQuestion.findFirstOrThrow({ where: { acquisitionId, libraryKey: "WS02-08" } });
    await expect(assignQuestion(users.im.id, acquisitionId, q.id, { ownerId: users.outsider.id, dueDate: null })).rejects.toThrow("member");
    await assignQuestion(users.im.id, acquisitionId, q.id, { ownerId: users.pd.id, dueDate: new Date("2027-01-15") });
    await markNotApplicable(users.im.id, acquisitionId, q.id, "Covered by the financial DD report");
    const row = await db.ddQuestion.findUniqueOrThrow({ where: { id: q.id } });
    expect([row.ownerId, row.status, row.answer]).toEqual([users.pd.id, "NOT_APPLICABLE", "Not applicable: Covered by the financial DD report"]);
  });

  it("hides another acquisition's assessment", async () => {
    await expect(getAssessment(users.outsider.id, acquisitionId)).rejects.toBeInstanceOf(AccessDeniedError);
  });
});

describe("assessment slides 3, 8, 9 and 10", () => {
  it("use approved records only, stay draft while proposals await review, and title with the conclusion", async () => {
    const { getDeckPreview, exportDeck } = await import("@/modules/presentation/service");
    await proposeAssessment(users.im.id, acquisitionId, (await upload("Investment thesis", "05-investment-thesis.docx")).id, ai);
    await proposeAssessment(users.im.id, acquisitionId, (await upload("DD notes", "06-dd-findings-notes.docx")).id, ai);
    const slide = async (n: number) => (await getDeckPreview(users.im.id, acquisitionId)).find((s) => s.number === n)!;

    expect((await slide(9)).isDraft).toBe(true);
    expect((await slide(9)).title).toBe("Risk assessment"); // nothing approved yet

    // Approve every risk and thesis item; the slides then carry conclusions.
    for (const r of await db.risk.findMany({ where: { acquisitionId } })) await approveRisk(users.im.id, acquisitionId, r.id);
    for (const t of await db.thesisItem.findMany({ where: { acquisitionId } })) await approveThesisItem(users.im.id, acquisitionId, t.id);
    const risks = await slide(9);
    expect(risks.isDraft).toBe(false);
    expect(risks.title).toBe("2 high risks, led by: Loss of key customer relationships if the CEO steps back");
    expect(risks.table!.rows[0].cells[0]).toBe("High 20 ▲");
    const thesis = await slide(3);
    expect(thesis.title).toBe("5 measurable objectives rest on 4 assumptions that diligence must test");
    expect(thesis.isDraft).toBe(false);

    // Maturity: draft until all four priority functions are approved with targets.
    const ws05 = await db.maturityAssessment.findFirstOrThrow({ where: { acquisitionId, workstream: "WS05" } });
    await approveMaturity(users.im.id, acquisitionId, ws05.id, { currentLevel: 1, targetLevel: 3, targetReason: "Second-line team before the founders leave" });
    const maturity = await slide(8);
    expect(maturity.isDraft).toBe(true);
    expect(maturity.title).toBe("Operational maturity"); // three priority functions still await review
    for (const m of await db.maturityAssessment.findMany({ where: { acquisitionId, status: "PROPOSED" } })) {
      await approveMaturity(users.im.id, acquisitionId, m.id, { currentLevel: m.currentLevel, targetLevel: 3, targetReason: "Group standard" });
    }
    const full = await slide(8);
    expect([full.isDraft, full.title]).toEqual([false, "Largest maturity gap is Leadership and succession: from Informal to Established"]);

    await startDueDiligence(users.im.id, acquisitionId);
    const dd = await slide(10);
    expect(dd.title).toBe("Due diligence is 0% complete, with 18 critical questions outstanding");
    expect(dd.table!.rows).toHaveLength(16);

    const { file } = await exportDeck(users.im.id, acquisitionId);
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(file);
    const s9 = await zip.files["ppt/slides/slide9.xml"].async("string");
    expect(s9).toContain("Loss of key customer relationships");
    expect(s9).toContain("illustrative");
  });
});
