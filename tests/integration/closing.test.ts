import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FixtureProvider } from "@/ai/fixture";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { approveEnvelope } from "@/modules/growth/economics";
import { PlanningError } from "@/modules/planning/errors";
import { acceptRisk, approvePlan, getGates } from "@/modules/planning/gates";
import { acknowledgeHandover, getHandover } from "@/modules/planning/handover";
import { addMandateItem, decideMandateItem } from "@/modules/planning/mandate";
import { getObligations, proposeObligations, rejectObligation, validateObligation } from "@/modules/planning/obligations";
import { editActivity, generateActivities } from "@/modules/planning/plan";
import { getReadiness, startReadinessChecklist, updateReadinessItem } from "@/modules/planning/readiness";
import { changeCompletionDate, decideDateChange, getDateChangePreview, recordStage } from "@/modules/planning/stages";
import { AccessDeniedError } from "@/security/access";
import { recordAnswer, startEmploymentChecks } from "@/modules/people/checks";
import { getInvestmentCase } from "@/modules/investment-case/queries";
import { lockCase } from "@/modules/investment-case/service";
import { resetDatabase } from "../support/fixtures";

const docs = path.join(process.cwd(), "test-data/project-atlas");
const expected = JSON.parse(readFileSync(path.join(docs, "expected-results/07-draft-spa-extract.json"), "utf8"));
const ai = new FixtureProvider();

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  await db.acquisitionMember.create({ data: { acquisitionId, userId: users.pd.id, role: "PORTFOLIO_DIRECTOR" } });
});

afterAll(async () => {
  await db.$disconnect();
});

async function uploadSpa() {
  const data = new Uint8Array(readFileSync(path.join(docs, "synthetic-documents/07-draft-spa-extract.docx")));
  return (await uploadDocument(users.im.id, acquisitionId, { title: "Draft SPA", fileName: "07-draft-spa-extract.docx", data })).version;
}

describe("obligations (FR-20): proposed with checked quotes, validated by a person", () => {
  it("proposes the obligations in the answer key, every quote verified, none validated", async () => {
    const v = await uploadSpa();
    expect(await proposeObligations(users.im.id, acquisitionId, v.id, ai)).toEqual({ obligations: expected.obligations, dropped: 0, unverified: 0 });
    const rows = await getObligations(users.im.id, acquisitionId);
    expect(rows.every((o) => o.status === "PROPOSED" && o.citations.every((c) => c.quoteVerified))).toBe(true);
    expect(Object.fromEntries(rows.map((o) => [o.title, o.dueDay]))).toEqual(expected.dueDays);
    expect(rows.filter((o) => o.discretionary)).toHaveLength(expected.discretionary);
  });

  it("validated mandatory obligations become plan activities that end on their deadline; discretionary ones don't", async () => {
    const v = await uploadSpa();
    await proposeObligations(users.im.id, acquisitionId, v.id, ai);
    const rows = await getObligations(users.im.id, acquisitionId);
    const guarantee = rows.find((o) => o.title.startsWith("Replace founder"))!;
    const incentive = rows.find((o) => o.title.startsWith("Optional management"))!;
    const consent = rows.find((o) => o.title.startsWith("Calder"))!;
    await validateObligation(users.im.id, acquisitionId, guarantee.id);
    await validateObligation(users.im.id, acquisitionId, incentive.id);
    await expect(validateObligation(users.im.id, acquisitionId, consent.id, { dueDay: -7 })).rejects.toThrow(/why you changed/);
    await validateObligation(users.im.id, acquisitionId, consent.id, { dueDay: -7, note: "Lawyers want it a week early" });
    await expect(rejectObligation(users.im.id, acquisitionId, guarantee.id, "x")).rejects.toThrow(PlanningError);

    await generateActivities(users.im.id, acquisitionId);
    const acts = await db.activity.findMany({ where: { acquisitionId, sourceType: "OBLIGATION" } });
    expect(acts).toHaveLength(2);
    const g = acts.find((a) => a.sourceId === guarantee.id)!;
    expect(g.startDay + g.durationDays - 1).toBe(30);
    expect(g).toMatchObject({ mandatory: true, priority: "CRITICAL", title: "Meet obligation: Replace founder's personal lease guarantee" });
    const c = acts.find((a) => a.sourceId === consent.id)!;
    expect(c.startDay + c.durationDays - 1).toBe(-7);
    expect(c.phase).toBe("PRE_CLOSE");
  });
});

describe("Day 1 readiness (FR-22)", () => {
  it("starts from the library once, and needs evidence before a critical item is ready", async () => {
    expect(await startReadinessChecklist(users.im.id, acquisitionId)).toBe(14);
    expect(await startReadinessChecklist(users.im.id, acquisitionId)).toBe(0);
    const { items, summary } = await getReadiness(users.im.id, acquisitionId);
    expect(summary).toMatchObject({ total: 14, resolved: 0, percent: 0, critical: 8, criticalOpen: 8 });
    const bank = items.find((i) => i.libraryKey === "D1-BNK-01")!;
    const base = { ownerRole: "Finance lead", dueDay: -5, evidence: null, contingency: null, escalation: "Group CFO", statusReason: null };
    await expect(updateReadinessItem(users.im.id, acquisitionId, bank.id, { ...base, status: "READY" })).rejects.toThrow(/evidence/);
    await updateReadinessItem(users.im.id, acquisitionId, bank.id, { ...base, status: "READY", evidence: "Mandate form signed by both banks" });
    await expect(updateReadinessItem(users.im.id, acquisitionId, items[0].id, { ...base, status: "NOT_APPLICABLE" })).rejects.toThrow(/not applicable/);
    expect((await getReadiness(users.im.id, acquisitionId)).summary).toMatchObject({ resolved: 1, criticalOpen: 7, percent: 7 });
  });
});

describe("deal stages and completion date (FR-23)", () => {
  it("proposes new plan dates when completion moves, and applies them only when accepted", async () => {
    await changeCompletionDate(users.im.id, acquisitionId, new Date("2027-03-31"), "Expected");
    await generateActivities(users.im.id, acquisitionId);
    const moved = await changeCompletionDate(users.im.id, acquisitionId, new Date("2027-04-14"), "Regulator timing");
    expect(moved.applied).toBe(false);
    expect((await db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId } })).expectedCompletion!.toISOString().slice(0, 10)).toBe("2027-03-31");

    const preview = (await getDateChangePreview(users.im.id, acquisitionId, new Date("2027-01-01")))!;
    expect(preview.shiftDays).toBe(14);
    const kickoff = preview.rows.find((r) => r.title.startsWith("Integration kick-off"))!;
    expect(kickoff.oldStart.toISOString().slice(0, 10)).toBe("2027-03-10");
    expect(kickoff.newStart.toISOString().slice(0, 10)).toBe("2027-03-24");
    expect(preview.late).toBe(0);

    await decideDateChange(users.im.id, acquisitionId, preview.id, true);
    expect((await db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId } })).expectedCompletion!.toISOString().slice(0, 10)).toBe("2027-04-14");
    await expect(decideDateChange(users.im.id, acquisitionId, preview.id, true)).rejects.toThrow(PlanningError);
  });

  it("records milestones; completion on a different day proposes a date change; hold needs a reason", async () => {
    await changeCompletionDate(users.im.id, acquisitionId, new Date("2027-03-31"), "Expected");
    await generateActivities(users.im.id, acquisitionId);
    await recordStage(users.im.id, acquisitionId, { stage: "SPA_SIGNED", occurredOn: new Date("2027-02-15"), note: "" });
    const done = await recordStage(users.im.id, acquisitionId, { stage: "COMPLETED", occurredOn: new Date("2027-04-07"), note: "" });
    expect(done.dateChange).toMatchObject({ applied: false });
    expect((await db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId } })).stage).toBe("COMPLETED");
    await expect(recordStage(users.im.id, acquisitionId, { stage: "ON_HOLD", occurredOn: new Date(), note: " " })).rejects.toThrow(/reason/);
    await expect(recordStage(users.im.id, acquisitionId, { stage: "PLAN_APPROVED", occurredOn: new Date(), note: "x" })).rejects.toThrow(PlanningError);
    expect(await db.stageEvent.count({ where: { acquisitionId } })).toBe(2);
  });
});

describe("approval gates, risk acceptance and plan approval", () => {
  async function seriousRisk() {
    return db.risk.create({
      data: { acquisitionId, workstream: "WS05", title: "Founder dependency", description: "d", consequence: "c", impactPeople: 5, likelihood: 4, urgency: 4, confidence: "MEDIUM", mitigation: "Second-line team", status: "APPROVED" },
    });
  }

  it("blocks approval until gates 1 to 8 pass, then lets only the Portfolio Director approve; changes need re-approval", async () => {
    const risk = await seriousRisk();
    await changeCompletionDate(users.im.id, acquisitionId, new Date("2027-03-31"), "Expected");
    await generateActivities(users.im.id, acquisitionId);
    let g = await getGates(users.pd.id, acquisitionId);
    expect(g.gates.filter((x) => !x.passed).map((x) => x.number)).toEqual([1, 6, 8, 9]); // DD and Day 1 not started; no envelope; no locked investment case; not approved
    await expect(approvePlan(users.pd.id, acquisitionId, "")).rejects.toThrow(/Failing: 1 Critical gaps resolved/);

    // Gate 1: no critical DD questions in this test, and every critical Day 1 item is ready or not applicable.
    await db.ddQuestion.create({ data: { acquisitionId, workstream: "WS02", libraryKey: "WS02-99", text: "Q", priority: "NORMAL" } });
    await startReadinessChecklist(users.im.id, acquisitionId);
    for (const item of await db.readinessItem.findMany({ where: { acquisitionId, critical: true } })) {
      await updateReadinessItem(users.im.id, acquisitionId, item.id, { status: "NOT_APPLICABLE", ownerRole: item.ownerRole, dueDay: item.dueDay, evidence: null, contingency: null, escalation: null, statusReason: "Test" });
    }
    // This is a UK deal, so every employment check also needs a specialist's answer (D-34).
    expect((await getGates(users.pd.id, acquisitionId)).gates[0].problems).toEqual(["The employment checks aren't finished. The HR lead has the details."]);
    await startEmploymentChecks(users.im.id, acquisitionId);
    for (const c of await db.employmentCheck.findMany({ where: { acquisitionId } })) {
      await recordAnswer(users.im.id, acquisitionId, c.id, { answer: "Test answer", answeredBy: "Fictional Law LLP", answeredOn: new Date("2026-12-01") });
    }
    expect((await getGates(users.pd.id, acquisitionId)).gates[0].passed).toBe(true);
    // Gate 2: removing the mitigation activity leaves the risk unhandled until the PD accepts it.
    const mitigation = await db.activity.findFirstOrThrow({ where: { sourceId: risk.id } });
    await db.activity.update({ where: { id: mitigation.id }, data: { removed: true } });
    g = await getGates(users.pd.id, acquisitionId);
    expect(g.gates[1].problems[0]).toMatch(/Founder dependency/);
    await expect(acceptRisk(users.im.id, acquisitionId, risk.id, "ok")).rejects.toThrow(AccessDeniedError);
    await acceptRisk(users.pd.id, acquisitionId, risk.id, "Founders stay 12 months; acceptable");

    // Gate 3: an approved mandatory mandate item without an activity fails until the plan is regenerated.
    const m = await addMandateItem(users.im.id, acquisitionId, { kind: "MANDATORY", workstream: "WS02", text: "Group reporting" });
    await decideMandateItem(users.pd.id, acquisitionId, m.id, "APPROVED");
    expect((await getGates(users.pd.id, acquisitionId)).gates[2].passed).toBe(false);
    await generateActivities(users.im.id, acquisitionId);

    // Gate 6: generated activities carry effort estimates; the Portfolio Director approves the investment envelope.
    g = await getGates(users.pd.id, acquisitionId);
    expect(g.gates.find((x) => x.key === "cost-resource")!.problems).toEqual(["The Portfolio Director hasn't approved the investment envelope (Value Creation)."]);
    await approveEnvelope(users.pd.id, acquisitionId, "");

    // Gate 8: the investment case is locked once investment approval is recorded (D-36).
    await db.thesisItem.create({ data: { acquisitionId, kind: "ASSUMPTION", title: "Founders stay", detail: "d", status: "APPROVED" } });
    await recordStage(users.im.id, acquisitionId, { stage: "INVESTMENT_APPROVAL", occurredOn: new Date("2027-01-10"), note: "" });
    expect((await getGates(users.pd.id, acquisitionId)).readyForApproval).toBe(false);
    const c = await getInvestmentCase(users.pd.id, acquisitionId);
    await lockCase(users.pd.id, acquisitionId, c.scope === "all" ? c.draftHash : "", "");

    g = await getGates(users.pd.id, acquisitionId);
    expect(g.readyForApproval).toBe(true);
    await expect(approvePlan(users.im.id, acquisitionId, "")).rejects.toThrow(AccessDeniedError);
    await approvePlan(users.pd.id, acquisitionId, "Approved at portfolio review");
    g = await getGates(users.pd.id, acquisitionId);
    expect(g.approved).toBe(true);
    expect((await db.acquisition.findUniqueOrThrow({ where: { id: acquisitionId } })).stage).toBe("PLAN_APPROVED");

    // Any change to the plan means it needs approving again.
    const any = await db.activity.findFirstOrThrow({ where: { acquisitionId, ruleKey: "STD-REVIEW-30" } });
    await editActivity(users.im.id, acquisitionId, any.id, { title: any.title, workstream: any.workstream, startDay: 29, durationDays: 1, priority: any.priority, ownerRole: any.ownerRole, successCriteria: any.successCriteria });
    g = await getGates(users.pd.id, acquisitionId);
    expect(g.approved).toBe(false);
    expect(g.lastApproval?.current).toBe(false);
    expect(await db.auditEvent.count({ where: { acquisitionId, action: { in: ["risk.accepted", "plan.approved"] } } })).toBe(2);
  });
});

describe("M&A handover (FR-21)", () => {
  it("is built from approved records only and acknowledged by the Integration Manager; changes show", async () => {
    await db.thesisItem.create({ data: { acquisitionId, kind: "OBJECTIVE", title: "Protect the customer base", detail: "d", successMeasure: "GRR >= 92%", status: "APPROVED" } });
    await db.thesisItem.create({ data: { acquisitionId, kind: "ASSUMPTION", title: "Not approved", detail: "d" } });
    let h = await getHandover(users.im.id, acquisitionId);
    expect(h.content.thesis.map((t) => t.title)).toEqual(["Protect the customer base"]);
    expect(h.content.assumptions).toEqual([]);
    expect(h.acknowledgement).toBeNull();

    await expect(acknowledgeHandover(users.pd.id, acquisitionId, "")).rejects.toThrow(AccessDeniedError);
    await acknowledgeHandover(users.im.id, acquisitionId, "Read with the deal team");
    await expect(acknowledgeHandover(users.im.id, acquisitionId, "")).rejects.toThrow(/already acknowledged/);
    expect((await getHandover(users.im.id, acquisitionId)).acknowledgement).toMatchObject({ current: true, note: "Read with the deal team" });

    await db.risk.create({ data: { acquisitionId, workstream: "WS05", title: "New risk", description: "d", consequence: "c", impactPeople: 3, likelihood: 2, urgency: 2, confidence: "LOW", mitigation: "m", status: "APPROVED" } });
    h = await getHandover(users.im.id, acquisitionId);
    expect(h.acknowledgement?.current).toBe(false);
  });
});
