import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { AccessDeniedError } from "@/security/access";
import { createAcquisition, deleteAcquisition, getDeletionSummary } from "@/modules/acquisitions/service";
import { ask } from "@/modules/advisor/ask";
import { proposeFromAllDocuments } from "@/modules/assessment/proposals";
import { getAssessment, getDdOptions } from "@/modules/assessment/queries";
import { addComment, getDiscussion, requestReview } from "@/modules/collaboration/service";
import { getReviewCounts, getVersionForReview, listDocuments, uploadDocument } from "@/modules/documents/service";
import { getDecisionRegister } from "@/modules/governance/register";
import { getGrowth } from "@/modules/growth/queries";
import { getRoadmap, getThesisCoverage } from "@/modules/growth/roadmap";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { getProfile } from "@/modules/knowledge-base/profile";
import { listFactsForVersion } from "@/modules/knowledge-base/queries";
import { approveFact } from "@/modules/knowledge-base/review";
import { getCaseForDeck, getCaseWork, getInvestmentCase } from "@/modules/investment-case/queries";
import { checkAssumption, decideDrift, linkActivity, lockCase, recordReading, saveCaseDraft } from "@/modules/investment-case/service";
import { getGates } from "@/modules/planning/gates";
import { getHandover } from "@/modules/planning/handover";
import { getObligations } from "@/modules/planning/obligations";
import { getIntegration } from "@/modules/planning/queries";
import { getReadiness } from "@/modules/planning/readiness";
import { getDateChangePreview, getStageHistory, recordStage } from "@/modules/planning/stages";
import { exportDeck, exportPdf, exportWorkbook, getDeckPreview, getStudio } from "@/modules/presentation/service";
import { setSlideTitle } from "@/modules/presentation/slide-edits";
import { addMember, getTeam } from "@/modules/team/service";
import { resetDatabase } from "../support/fixtures";

/**
 * Security pack (milestone 8): someone who isn't on an acquisition gets nothing from it, through every read and
 * write the app offers, and the answer is the same "not found" as for an acquisition that doesn't exist (PRD
 * section 9; CLAUDE.md security rules).
 */
let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;
let versionId: string;
let factId: string;
const MISSING = "c000000000000000000000000";

beforeAll(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  const file = "02-information-memorandum.pdf";
  const data = new Uint8Array(readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents", file)));
  versionId = (await uploadDocument(users.im.id, acquisitionId, { title: "IM", fileName: file, data })).version.id;
  await runExtraction(users.im.id, acquisitionId, versionId);
  factId = (await db.fact.findFirstOrThrow({ where: { acquisitionId } })).id;
}, 60_000);

afterAll(async () => {
  await db.$disconnect();
});

type Call = [string, (actor: string, acq: string) => Promise<unknown>];
const reads: Call[] = [
  ["profile", (u, a) => getProfile(u, a)],
  ["document list", (u, a) => listDocuments(u, a)],
  ["review counts", (u, a) => getReviewCounts(u, a)],
  ["document review", (u, a) => getVersionForReview(u, a, versionId)],
  ["facts of a document", (u, a) => listFactsForVersion(u, a, versionId)],
  ["assessment", (u, a) => getAssessment(u, a)],
  ["DD options", (u, a) => getDdOptions(u, a)],
  ["integration plan", (u, a) => getIntegration(u, a)],
  ["obligations", (u, a) => getObligations(u, a)],
  ["Day 1 readiness", (u, a) => getReadiness(u, a)],
  ["approval gates", (u, a) => getGates(u, a)],
  ["investment case", (u, a) => getInvestmentCase(u, a)],
  ["investment case work", (u, a) => getCaseWork(u, a)],
  ["investment case slide block", (u, a) => getCaseForDeck(u, a)],
  ["handover", (u, a) => getHandover(u, a)],
  ["stage history", (u, a) => getStageHistory(u, a)],
  ["date change preview", (u, a) => getDateChangePreview(u, a)],
  ["growth", (u, a) => getGrowth(u, a)],
  ["roadmap", (u, a) => getRoadmap(u, a)],
  ["thesis coverage", (u, a) => getThesisCoverage(u, a)],
  ["deck preview", (u, a) => getDeckPreview(u, a)],
  ["Presentation Studio", (u, a) => getStudio(u, a)],
  ["PowerPoint export", (u, a) => exportDeck(u, a)],
  ["Excel export", (u, a) => exportWorkbook(u, a)],
  ["PDF export", (u, a) => exportPdf(u, a)],
  ["team", (u, a) => getTeam(u, a)],
  ["decision register", (u, a) => getDecisionRegister(u, a, {})],
  ["record discussion", (u, a) => getDiscussion(u, a, "fact", factId)],
  ["Ask A2IK", (u, a) => ask(u, a, "What are the biggest risks?")],
  ["deletion summary", (u, a) => getDeletionSummary(u, a)],
];
const writes: Call[] = [
  ["upload", (u, a) => uploadDocument(u, a, { title: "x", fileName: "x.pdf", data: new Uint8Array([37, 80, 68, 70, 45, 49]) })],
  ["extraction", (u, a) => runExtraction(u, a, versionId)],
  ["assessment proposals", (u, a) => proposeFromAllDocuments(u, a)],
  ["approve a fact", (u, a) => approveFact(u, a, factId)],
  ["record a deal stage", (u, a) => recordStage(u, a, { stage: "ON_HOLD", occurredOn: new Date("2027-01-05"), note: "" })],
  ["add a team member", (u, a) => addMember(u, a, u, "INTEGRATION_MANAGER")],
  ["comment", (u, a) => addComment(u, a, "fact", factId, "hello", [])],
  ["ask for review", (u, a) => requestReview(u, a, "fact", factId, { assigneeId: users.im.id, dueOn: null, note: "" })],
  ["edit a slide title", (u, a) => setSlideTitle(u, a, 1, "Mine")],
  ["lock the investment case", (u, a) => lockCase(u, a, "x", "")],
  ["save a case target", (u, a) => saveCaseDraft(u, a, "x", { wording: "", fieldKey: "", unit: "", direction: null, startValue: null, targetValue: null, dueOn: null, ownerId: null })],
  ["check an assumption", (u, a) => checkAssumption(u, a, "x", "x", { status: "BROKEN", evidence: ["x"], note: "" })],
  ["decide on a drift", (u, a) => decideDrift(u, a, "x", { choice: "ACCEPT", reason: "x" })],
  ["enter a target figure", (u, a) => recordReading(u, a, "x", "x", { day: 30, value: 1, asOf: new Date("2027-01-05"), source: "x", note: "" })],
  ["link an activity", (u, a) => linkActivity(u, a, "x", "RISK", "x")],
  ["delete the acquisition", (u, a) => deleteAcquisition(u, a, "Project Atlas")],
];

describe("acquisition isolation (security pack)", () => {
  it.each(reads)("a non-member can't read the %s", async (_name, call) => {
    await expect(call(users.outsider.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
  });

  it.each(writes)("a non-member can't %s", async (_name, call) => {
    await expect(call(users.outsider.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
  });

  it.each(reads)("the %s of an acquisition that doesn't exist gives the same answer", async (_name, call) => {
    const forbidden = await call(users.outsider.id, acquisitionId).catch((e: Error) => e.message);
    const missing = await call(users.outsider.id, MISSING).catch((e: Error) => e.message);
    expect(missing).toBe(forbidden);
  });

  it("nothing was changed or recorded by the refused attempts", async () => {
    expect(await db.acquisition.count()).toBe(1);
    expect(await db.document.count({ where: { acquisitionId } })).toBe(1);
    expect(await db.fact.count({ where: { acquisitionId, status: "APPROVED" } })).toBe(0);
    expect(await db.comment.count()).toBe(0);
    expect(await db.acquisitionMember.count({ where: { acquisitionId, userId: users.outsider.id } })).toBe(0);
  });
});
