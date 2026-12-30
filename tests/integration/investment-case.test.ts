import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { FixtureProvider } from "@/ai/fixture";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { proposeFromAllDocuments } from "@/modules/assessment/proposals";
import { approveFinding, approveThesisItem } from "@/modules/assessment/review";
import { getBoard } from "@/modules/board/queries";
import { getMyActions } from "@/modules/collaboration/service";
import { deleteDocument } from "@/modules/documents/delete";
import { uploadDocument } from "@/modules/documents/service";
import { getDecisionRegister } from "@/modules/governance/register";
import { CaseError } from "@/modules/investment-case/access";
import { statementKey } from "@/modules/investment-case/drift";
import { getInvestmentCase, type InvestmentCase } from "@/modules/investment-case/queries";
import { checkAssumption, decideDrift, linkActivity, lockCase, recordReading, saveCaseDraft, type DraftInput } from "@/modules/investment-case/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { approveFact } from "@/modules/knowledge-base/review";
import { getGates } from "@/modules/planning/gates";
import { addMandateItem, decideMandateItem } from "@/modules/planning/mandate";
import { addActivity, generateActivities } from "@/modules/planning/plan";
import { recordStage } from "@/modules/planning/stages";
import { getDeckPreview } from "@/modules/presentation/service";
import { addMember, removeMember } from "@/modules/team/service";
import { AccessDeniedError } from "@/security/access";
import { resetDatabase } from "../support/fixtures";

/** The investment case (D-36) on Project Brij, whose five thesis assumptions are all in doubt before completion. */
const docs = path.join(process.cwd(), "test-data/project-brij/synthetic-documents");
const THESIS = "03-investment-thesis.docx", FDD = "09-financial-due-diligence.docx", CDD = "10-commercial-due-diligence.pdf", TALKS = "14-management-interviews.docx";
const EBITDA = "Adjusted EBITDA of £1,394,000 is sustainable", NRR = "Net revenue retention is 104%", FOUNDERS = "Both founders stay for 24 months";

let users: Awaited<ReturnType<typeof resetDatabase>>;
let id: string;
const versions = new Map<string, string>();

beforeEach(async () => {
  users = await resetDatabase();
  id = (await createAcquisition(users.im.id, { codeName: "Project Brij", sector: "Retail Software", country: "GB", currency: "GBP" })).id;
  await addMember(users.im.id, id, users.pd.id, "PORTFOLIO_DIRECTOR");
  await addMember(users.im.id, id, users.lead.id, "FUNCTIONAL_LEAD");
  for (const file of [THESIS, FDD, CDD, TALKS]) {
    const { version } = await uploadDocument(users.im.id, id, { title: file, fileName: file, data: new Uint8Array(readFileSync(path.join(docs, file))) });
    versions.set(file, version.id);
  }
  await proposeFromAllDocuments(users.im.id, id, new FixtureProvider());
  for (const t of await db.thesisItem.findMany({ where: { acquisitionId: id } })) await approveThesisItem(users.im.id, id, t.id);
  for (const file of [FDD, CDD]) await runExtraction(users.im.id, id, versions.get(file)!);
}, 60_000);
afterAll(async () => {
  await db.$disconnect();
});

async function load(userId = users.pd.id): Promise<InvestmentCase> {
  const c = await getInvestmentCase(userId, id);
  if (c.scope !== "all") throw new Error("expected the whole case");
  return c;
}
const row = async (title: string) => (await load()).rows.find((r) => r.statement.title === title || r.original === title)!;
const input = (over: Partial<DraftInput> = {}): DraftInput => ({ wording: "", fieldKey: "", unit: "", direction: null, startValue: null, targetValue: null, dueOn: null, ownerId: null, ...over });
const save = async (title: string, over: Partial<DraftInput>) => saveCaseDraft(users.im.id, id, (await row(title)).statement.thesisItemId, input(over));
const approveInvestment = () => recordStage(users.im.id, id, { stage: "INVESTMENT_APPROVAL", occurredOn: new Date("2027-01-15"), note: "" });
const lock = async (reason = "") => lockCase(users.pd.id, id, (await load()).draftHash, reason);
async function approveFacts() {
  for (const f of await db.fact.findMany({ where: { acquisitionId: id, status: "PROPOSED", fieldKey: { in: ["ebitda_supported_adjusted", "nrr_pct", "grr_pct"] } } })) await approveFact(users.im.id, id, f.id);
}
/** Numbers on the two assumptions code can compare, then version 1. */
async function lockWithNumbers() {
  await save(EBITDA, { fieldKey: "ebitda_supported_adjusted", direction: "AT_LEAST", targetValue: 1_394_000 });
  await save(NRR, { fieldKey: "nrr_pct", direction: "AT_LEAST", targetValue: 104 });
  await approveInvestment();
  await lock();
}
const gate8 = async (userId = users.pd.id) => (await getGates(userId, id)).gates[7];

describe("locking the case", () => {
  it("needs investment approval, the Portfolio Director and the case they were shown", async () => {
    expect(await gate8()).toMatchObject({ key: "investment-case", passed: false });
    await expect(lock()).rejects.toThrow(/Investment approval/);
    await approveInvestment();
    const { draftHash } = await load();
    await expect(lockCase(users.im.id, id, draftHash, "")).rejects.toThrow(AccessDeniedError);
    await save(NRR, { fieldKey: "nrr_pct", direction: "AT_LEAST", targetValue: 104 });
    await expect(lockCase(users.pd.id, id, draftHash, "")).rejects.toThrow(/edited since/);
    expect((await getMyActions(users.pd.id)).map((a) => a.text)).toContain("Lock the investment case");
    await lock();
    const [v] = (await load()).versions;
    expect(v).toMatchObject({ version: 1, reason: null, lockedBy: "Test pd" });
    expect([v.items.filter((s) => s.kind === "OBJECTIVE").length, v.items.filter((s) => s.kind === "ASSUMPTION").length, v.items.length]).toEqual([6, 5, 11]);
    await expect(lock("again")).rejects.toThrow(/Nothing has changed/);
  });

  it("refuses half-entered numbers", async () => {
    await expect(save(NRR, { targetValue: 104, direction: "AT_LEAST" })).rejects.toThrow(/what the number counts/);
    await expect(save(NRR, { targetValue: 104, fieldKey: "nrr_pct" })).rejects.toThrow(/minimum or a maximum/);
    await expect(save(NRR, { fieldKey: "nrr_pct", direction: "AT_LEAST" })).rejects.toThrow(/number that was assumed/);
    await expect(save(NRR, { fieldKey: "company_name", targetValue: 1, direction: "AT_LEAST" })).rejects.toThrow(/from the list/);
    await expect(save("Keep existing customers", { ownerId: users.outsider.id })).rejects.toThrow(/team member/);
  });

  it("a change waits until a new version is locked with a reason, and version 1 stays as it was", async () => {
    await lockWithNumbers();
    await approveFacts();
    await save(EBITDA, { wording: "Supported EBITDA of £1,258,000 is sustainable", fieldKey: "ebitda_supported_adjusted", direction: "AT_LEAST", targetValue: 1_258_000 });
    let r = await row(EBITDA);
    expect(r).toMatchObject({ changeWaiting: true, shown: { targetValue: 1_394_000 }, state: { status: "BROKEN" } });
    await expect(lock()).rejects.toThrow(/why the case is changing/);
    await lock("Diligence supports less profit; the price was lowered");
    r = await row(EBITDA);
    expect(r).toMatchObject({ changeWaiting: false, shown: { title: "Supported EBITDA of £1,258,000 is sustainable", reworded: true, targetValue: 1_258_000 }, state: { status: "HOLDING" } });
    const { versions: all } = await load();
    expect(all.map((v) => [v.version, v.reason])).toEqual([[2, "Diligence supports less profit; the price was lowered"], [1, null]]);
    expect(all[1].items.find((s) => s.title === EBITDA)).toMatchObject({ targetValue: 1_394_000, reworded: false });
  });

  it("can't be changed while the deal is on hold", async () => {
    await lockWithNumbers();
    await recordStage(users.im.id, id, { stage: "ON_HOLD", occurredOn: new Date("2027-01-20"), note: "Pause" });
    await expect(save(NRR, {})).rejects.toThrow(/on hold/);
    expect((await load()).can).toEqual({ edit: false, decide: false });
  });
});

describe("assumptions", () => {
  it("Brij's profit and retention assumptions are Broken from the approved figures alone", async () => {
    await lockWithNumbers();
    expect((await row(EBITDA)).state?.status).toBe("NOT_CHECKED"); // proposed figures don't count
    await approveFacts();
    expect((await row(EBITDA)).state).toMatchObject({ status: "BROKEN", byCode: true, explanation: "Supported adjusted EBITDA, FY2026: £1,258,000, £136,000 below the assumption." });
    expect((await row(NRR)).state).toMatchObject({ status: "BROKEN", explanation: "Net revenue retention (NRR), FY2026: 101%, 3 percentage points below the assumption." });
    const nrr = await row(NRR);
    await expect(checkAssumption(users.im.id, id, nrr.statement.thesisItemId, statementKey(nrr.shown), { status: "HOLDING", evidence: ["Finding:x"], note: "" })).rejects.toThrow(/Code compares/);
  });

  it("others are marked by a person, only with approved evidence, and need checking again when it goes", async () => {
    await lockWithNumbers();
    const r = await row(FOUNDERS);
    const finding = await db.finding.findFirstOrThrow({ where: { acquisitionId: id, title: "CTO expects to leave after nine months" } });
    const mark = (evidence: string[]) => checkAssumption(users.im.id, id, r.statement.thesisItemId, statementKey(r.shown), { status: "BROKEN", evidence, note: "He told us in the interview" });
    await expect(mark([])).rejects.toThrow(/at least one approved record/);
    await expect(mark([`Finding:${finding.id}`])).rejects.toThrow(/approved records/); // still a proposal
    await approveFinding(users.im.id, id, finding.id);
    await mark([`Finding:${finding.id}`]);
    expect(await row(FOUNDERS)).toMatchObject({ state: { status: "BROKEN", byCode: false }, check: { by: "Test im", evidenceLabels: ["Finding: CTO expects to leave after nine months"] } });
    await deleteDocument(users.im.id, id, versions.get(TALKS)!, TALKS);
    expect(await row(FOUNDERS)).toMatchObject({ state: { status: "NOT_CHECKED" }, check: null });
  });

  it("keeps the locked wording when the thesis document is deleted", async () => {
    await lockWithNumbers();
    await deleteDocument(users.im.id, id, versions.get(THESIS)!, THESIS);
    const c = await load();
    expect(c.rows).toEqual([]);
    expect(c.orphans).toHaveLength(11);
    expect(c.versions[0].items.map((s) => s.title)).toContain(NRR);
  });
});

describe("drift and the approval gate", () => {
  it("gate 8 fails until every broken assumption has a decision, and asks again when the figure moves", async () => {
    await lockWithNumbers();
    expect(await gate8()).toMatchObject({ passed: true, notes: [expect.stringContaining("haven't been checked")] });
    await approveFacts();
    expect(await gate8()).toMatchObject({ passed: false, problems: ["The investment case has a point waiting for the Portfolio Director's decision."] });
    const drift = async (title: string) => (await load()).drifts.find((d) => d.title === title)!;
    const decide = async (title: string, choice: "ACCEPT" | "CHANGE_CASE" | "BACK_ON_PLAN", reason = "Reason") => decideDrift(users.pd.id, id, (await drift(title)).key, { choice, reason });
    await expect(decide(NRR, "ACCEPT", " ")).rejects.toThrow(/reason/);
    await expect(decideDrift(users.im.id, id, (await drift(NRR)).key, { choice: "ACCEPT", reason: "x" })).rejects.toThrow(AccessDeniedError);
    await decide(NRR, "BACK_ON_PLAN", "Customer success team from month 3");
    await decide(EBITDA, "CHANGE_CASE");
    expect((await drift(EBITDA)).open).toBe(true); // saying so isn't enough: a new version has to be locked
    expect((await gate8()).passed).toBe(false);
    await decide(EBITDA, "ACCEPT", "Price already reflects it");
    expect((await gate8()).passed).toBe(true);

    // A newer figure that is still below the assumption needs its own decision.
    const old = await db.fact.findFirstOrThrow({ where: { acquisitionId: id, fieldKey: "nrr_pct", status: "APPROVED" } });
    await db.fact.create({ data: { acquisitionId: id, fieldKey: "nrr_pct", valueText: "98%", valueNumber: 98, unit: "%", period: "FY2027", status: "APPROVED", sourceType: old.sourceType } });
    expect((await gate8()).passed).toBe(false);
  });

  it("flags the starter mandate's 10 working days against Brij's 8, once approved", async () => {
    await save("Bring monthly reporting up to standard", { unit: "working days", direction: "AT_MOST", startValue: 18, targetValue: 8 });
    await approveInvestment();
    await lock();
    const m = await addMandateItem(users.im.id, id, { kind: "MANDATORY", workstream: "WS02", text: "Monthly management accounts in the group reporting format within 10 working days of month end." });
    expect((await load()).drifts).toEqual([]);
    await decideMandateItem(users.pd.id, id, m.id, "APPROVED");
    expect((await load()).drifts).toMatchObject([{ kind: "MANDATE_CLASH", title: "Bring monthly reporting up to standard", detail: expect.stringContaining("at most 8 working days. The approved mandate says 10 working days") }]);
  });

  it("flags hand-added work with no link, until someone says what it serves", async () => {
    await approveInvestment();
    await lock();
    await generateActivities(users.im.id, id);
    const a = await addActivity(users.im.id, id, { title: "Redesign the logo", workstream: "WS12", startDay: 5, durationDays: 5, priority: "NORMAL", successCriteria: "Done" });
    expect((await load()).drifts).toMatchObject([{ kind: "UNLINKED_WORK", serious: false, activityId: a.id }]);
    const objective = (await row("Keep existing customers")).statement.thesisItemId;
    await expect(linkActivity(users.im.id, id, a.id, "RISK", objective)).rejects.toThrow(CaseError);
    await linkActivity(users.im.id, id, a.id, "THESIS_OBJECTIVE", objective);
    expect((await load()).drifts).toEqual([]);
    // Regenerating the plan leaves the link alone.
    await generateActivities(users.im.id, id);
    expect((await load()).drifts).toEqual([]);
  });

  it("flags an objective whose activity was taken out of the plan", async () => {
    await approveInvestment();
    await lock();
    await generateActivities(users.im.id, id);
    await db.activity.updateMany({ where: { acquisitionId: id, sourceId: (await row("Keep existing customers")).statement.thesisItemId }, data: { removed: true } });
    expect((await load()).drifts).toMatchObject([{ kind: "NO_ACTIVITY", title: "Keep existing customers", serious: true }]);
  });
});

describe("reviews after Day 1", () => {
  const KEEP = "Keep existing customers", GROW = "Grow revenue from existing customers";
  const FEB = new Date("2027-02-05"); // Day 36
  const complete = () => db.acquisition.update({ where: { id }, data: { stage: "COMPLETED", expectedCompletion: new Date("2027-01-01") } });
  const reading = { day: 30, value: 90, asOf: new Date("2027-01-31"), source: "January accounts", note: "" };
  const record = async (over: Partial<Parameters<typeof recordReading>[4]> = {}, today = FEB, actor = users.im.id) => recordReading(actor, id, (await row(KEEP)).statement.thesisItemId, "grr_pct", { ...reading, ...over }, today);
  const at = async (user: string, today: Date) => {
    const c = await getInvestmentCase(user, id, today);
    if (c.scope !== "all") throw new Error("expected the whole case");
    return c;
  };
  beforeEach(async () => {
    await save(KEEP, { fieldKey: "grr_pct", direction: "AT_LEAST", startValue: 89, targetValue: 92, dueOn: new Date("2028-06-30"), ownerId: users.lead.id });
    await approveInvestment();
    await lock();
  });

  it("takes a figure only for a review that is open, with a source and a date that has passed", async () => {
    await expect(record()).rejects.toThrow(/review whose day has come/);
    await complete();
    await expect(record({ day: 60 })).rejects.toThrow(/review whose day has come/);
    await expect(record({ source: " " })).rejects.toThrow(/where the figure comes from/);
    await expect(record({ value: null })).rejects.toThrow(/Enter the figure/);
    await expect(record({ asOf: null })).rejects.toThrow(/date the figure is from/);
    await expect(record({ asOf: new Date("2027-03-01") })).rejects.toThrow(/later date than today/);
    await expect(record({}, FEB, users.lead.id)).rejects.toThrow(AccessDeniedError);
    const { statement: s } = await row(GROW);
    await expect(recordReading(users.im.id, id, s.thesisItemId, "", reading, FEB)).rejects.toThrow(/target number/);
    await expect(recordReading(users.im.id, id, (await row(KEEP)).statement.thesisItemId, "nrr_pct", reading, FEB)).rejects.toThrow(/target changed/);
    expect(await db.caseReading.count()).toBe(0);
  });

  it("shows the gap, keeps a corrected figure in the history, and asks editors until every target has one", async () => {
    await complete();
    const review = async (u: string) => (await getBoard(u, id, FEB)).cards.filter((c) => c.kind === "case").map((c) => [c.title, c.detail, c.mine]);
    expect(await review(users.im.id)).toEqual([["Day 30 review of the investment case", "0 of 1 figures entered", true]]);
    expect(await review(users.lead.id)).toEqual([]);
    await record({ value: 80 });
    await record();
    expect(await review(users.im.id)).toEqual([]);
    const c = await at(users.pd.id, FEB);
    expect(c.progress).toMatchObject([{ position: { status: "NOT_YET", explanation: "90%, 2 percentage points below the target of at least 92%." }, latest: { value: 90 }, readings: [{ value: 90, counts: true }, { value: 80, counts: false }] }]);
    expect(c.withoutTarget).toContain(GROW);
    expect(await db.auditEvent.count({ where: { action: "case.figure_recorded" } })).toBe(2);
    // The next review asks again.
    expect((await getBoard(users.im.id, id, new Date("2027-03-02"))).cards.find((x) => x.kind === "case")?.title).toBe("Day 60 review of the investment case");
  });

  it("stops counting a figure when the target measures something else", async () => {
    await complete();
    await record();
    await save(KEEP, { fieldKey: "nrr_pct", direction: "AT_LEAST", targetValue: 104 });
    await lock("Measured differently");
    expect((await at(users.pd.id, FEB)).progress).toMatchObject([{ position: { status: "NO_FIGURE" }, readings: [{ counts: false }] }]);
  });

  it("sets approved initiatives beside a revenue target", async () => {
    await save(GROW, { fieldKey: "revenue", direction: "AT_LEAST", startValue: 5_000_000, targetValue: 5_100_000 });
    await lock("Added a revenue target");
    const work = async () => (await at(users.pd.id, FEB)).progress.find((p) => p.target.title === GROW)!.work;
    expect(await work()).toMatchObject({ comparable: false });
    const o = await db.opportunity.create({ data: { acquisitionId: id, ref: "G-01", typeKey: "x", title: "Price uplift", description: "d", workstream: "WS10", benefitType: "REVENUE", benefitTarget: "All customers", successMeasure: "m", valueScore: 3, effortScore: 3, speedScore: 3, riskScore: 3, alignmentScore: 3, proposedById: users.im.id, cases: { create: { scenario: "BASE", oneOffCost: 1000, implementationMonths: 2, recurringCostPerYear: 0, annualBenefit: 60_000, benefitStartMonth: 3, rampMonths: 0, basis: "ASSUMPTION", assumptions: "a" } } } });
    expect(await work()).toMatchObject({ comparable: false });
    await db.opportunity.update({ where: { id: o.id }, data: { status: "APPROVED" } });
    expect(await work()).toMatchObject({ comparable: true, needed: 100_000, benefit: 60_000, gap: -40_000 });
  });

  it("slide 26 and the drift count are for the deal team; an owner sees only their own target's position", async () => {
    await complete();
    await record();
    const slide = async (u: string) => JSON.stringify((await getDeckPreview(u, id)).find((s) => s.number === 26));
    expect(await slide(users.pd.id)).toMatch(/Original case[\s\S]*Position now/);
    expect(await slide(users.lead.id)).not.toMatch(/Original case|Position now|January accounts/);
    expect((await getBoard(users.pd.id, id, FEB)).summary.drift).toEqual({ locked: true, toDecide: 0 });
    expect((await getBoard(users.lead.id, id, FEB)).summary.drift).toBeNull();
    expect(await getInvestmentCase(users.lead.id, id, FEB)).toMatchObject({ scope: "own", targets: [{ title: KEEP, progress: { position: { status: "NOT_YET" }, latest: { source: "January accounts" } } }] });
  });
});

describe("who sees what", () => {
  it("a functional lead sees only the targets they own, and no decision, card, gate detail or action", async () => {
    await save("Keep existing customers", { fieldKey: "grr_pct", direction: "AT_LEAST", startValue: 89, targetValue: 92, dueOn: new Date("2028-06-30"), ownerId: users.lead.id });
    await lockWithNumbers();
    await approveFacts();
    expect(await getInvestmentCase(users.lead.id, id)).toMatchObject({ scope: "own", targets: [{ title: "Keep existing customers", startValue: 89, targetValue: 92 }] });
    const drift = (await load()).drifts.find((d) => d.title === NRR)!;
    await decideDrift(users.pd.id, id, drift.key, { choice: "ACCEPT", reason: "Known" });

    const kinds = async (u: string) => (await getDecisionRegister(u, id)).rows.map((r) => r.action);
    expect(await kinds(users.pd.id)).toEqual(expect.arrayContaining(["case.locked", "drift.decided"]));
    expect((await kinds(users.lead.id)).filter((a) => a.startsWith("case.") || a.startsWith("drift."))).toEqual([]);
    const cards = async (u: string) => (await getBoard(u, id, new Date("2027-01-20"))).cards.filter((c) => ["lock-case", "decide-drift"].includes(c.key)).map((c) => [c.title, c.mine]);
    expect(await cards(users.pd.id)).toEqual([["1 point away from the investment case to decide", true]]);
    expect(await cards(users.im.id)).toEqual([["1 point away from the investment case to decide", false]]);
    expect(await cards(users.lead.id)).toEqual([]);
    expect(JSON.stringify(await gate8(users.lead.id))).not.toMatch(/EBITDA|retention/i);
    expect((await getMyActions(users.pd.id)).map((a) => a.text)).toContain("1 point away from the investment case waits for your decision");

    // Leaving the deal ends the ownership. The locked version is untouched.
    await removeMember(users.im.id, id, users.lead.id);
    expect((await row("Keep existing customers")).owner).toBeNull();
    expect((await load()).changes).toEqual({ added: [], changed: [], removed: [] });
  });
});
