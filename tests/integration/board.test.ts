import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { AccessDeniedError } from "@/security/access";
import { createAcquisition } from "@/modules/acquisitions/service";
import { startDueDiligence } from "@/modules/assessment/dd";
import { getBoard } from "@/modules/board/queries";
import { getMyActions, requestReview } from "@/modules/collaboration/service";
import { uploadDocument } from "@/modules/documents/service";
import { getRecordHistory } from "@/modules/governance/register";
import { planContent } from "@/modules/planning/gates";
import { assignOwner } from "@/modules/planning/owners";
import { addActivity, setActivityProgress } from "@/modules/planning/plan";
import { moveReadinessItem, startReadinessChecklist } from "@/modules/planning/readiness";
import { addMember, changeRole, removeMember } from "@/modules/team/service";
import { resetDatabase } from "../support/fixtures";

/** The deal board (D-31): cards come from existing records, follow each person's access, and moves are audited. */
const TODAY = new Date("2027-03-10T09:00:00Z");
let users: Awaited<ReturnType<typeof resetDatabase>>;
let id: string;
let activityId: string;

beforeEach(async () => {
  users = await resetDatabase();
  id = (await createAcquisition(users.im.id, { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "GB", currency: "GBP" })).id;
  await db.acquisition.update({ where: { id }, data: { expectedCompletion: new Date("2027-03-01") } });
  await addMember(users.im.id, id, users.pd.id, "PORTFOLIO_DIRECTOR");
  await addMember(users.im.id, id, users.lead.id, "FUNCTIONAL_LEAD");
  activityId = (await addActivity(users.im.id, id, { title: "Agree payroll cover", workstream: "WS04", startDay: 0, durationDays: 5, priority: "HIGH", ownerRole: "HR lead", successCriteria: "Rota signed" })).id;
});

afterAll(async () => {
  await db.$disconnect();
});

const find = async (user: string, key: string) => (await getBoard(user, id, TODAY)).cards.find((c) => c.key === key);
const activity = (user = users.im.id) => find(user, `activity-${activityId}`);

async function addRisk(chunkId: string) {
  return db.risk.create({
    data: { acquisitionId: id, workstream: "WS07", title: "Hidden risk", description: "d", consequence: "c", impactFinancial: 3, likelihood: 3, urgency: 3, confidence: "MEDIUM", mitigation: "m", citations: { create: { chunkId, quote: "q", quoteVerified: true } } },
  });
}

describe("cards", () => {
  it("shows an activity with its owner, date and lateness, and nothing is late on a paused deal", async () => {
    // Day 0 to day 4 from 1 March ends on 5 March, five days before "today".
    expect(await activity()).toMatchObject({ column: "TODO", owners: ["HR lead"], due: new Date("2027-03-05"), overdue: true, move: { type: "activity" } });
    const { summary } = await getBoard(users.im.id, id, TODAY);
    expect(summary).toMatchObject({ planTotal: 1, planDone: 0, troubled: 1, daysToCompletion: -9 });

    await db.acquisition.update({ where: { id }, data: { stage: "ON_HOLD" } });
    expect(await activity()).toMatchObject({ overdue: false, move: null });
    await expect(setActivityProgress(users.im.id, id, activityId, { progress: "DONE", note: "" })).rejects.toThrow(/on hold/);
  });

  it("groups due diligence questions into one card per workstream", async () => {
    await startDueDiligence(users.im.id, id);
    const total = await db.ddQuestion.count({ where: { acquisitionId: id, workstream: "WS04" } });
    expect((await getBoard(users.im.id, id, TODAY)).cards.filter((c) => c.kind === "dd")).toHaveLength(16);
    expect(await find(users.im.id, "dd-WS04")).toMatchObject({ column: "TODO", workstream: "WS04", move: null });

    const q = await db.ddQuestion.findFirstOrThrow({ where: { acquisitionId: id, workstream: "WS04" } });
    await db.ddQuestion.update({ where: { id: q.id }, data: { status: "ANSWERED", ownerId: users.lead.id } });
    expect(await find(users.im.id, "dd-WS04")).toMatchObject({ column: "NEEDS_APPROVAL", count: 1, mine: true, owners: ["Test lead"], detail: expect.stringContaining(`0 of ${total} closed · 1 to accept`) });
  });

  it("asks the right person for each decision", async () => {
    await db.mandateItem.create({ data: { acquisitionId: id, kind: "MANDATORY", workstream: "WS02", text: "Monthly reporting", createdById: users.im.id } });
    const key = "approve-mandate";
    expect(await find(users.pd.id, key)).toMatchObject({ title: "1 mandate item to decide", column: "NEEDS_APPROVAL", mine: true, move: null, owners: ["Portfolio Director"] });
    expect((await getBoard(users.pd.id, id, TODAY)).summary.decisions.map((c) => c.key)).toEqual([key]);
    expect((await getBoard(users.im.id, id, TODAY)).summary.decisions).toEqual([]);

    await db.acquisition.update({ where: { id }, data: { stage: "ABANDONED" } });
    expect((await getBoard(users.pd.id, id, TODAY)).summary.decisions).toEqual([]);
  });
});

describe("access", () => {
  it("leaves hidden records out of a functional lead's cards and counts", async () => {
    const data = readFileSync(path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf"));
    const { version } = await uploadDocument(users.im.id, id, { title: "IM", fileName: "im.pdf", data });
    const chunk = await db.documentChunk.findFirstOrThrow({ where: { versionId: version.id } });
    const risk = await addRisk(chunk.id);
    await requestReview(users.im.id, id, "risk", risk.id, { assigneeId: users.pd.id, dueOn: null, note: "" });

    const im = await getBoard(users.im.id, id, TODAY);
    expect(im.summary.waiting).toBe(1);
    expect(im.cards.filter((c) => c.kind === "review")).toMatchObject([{ title: expect.stringContaining("Hidden risk"), owners: ["Test pd"] }]);

    const lead = await getBoard(users.lead.id, id, TODAY);
    expect(lead.summary.waiting).toBe(0);
    expect(JSON.stringify(lead)).not.toContain("Hidden risk");
    expect(lead.cards.map((c) => c.kind)).toEqual(["activity"]);
  });

  it("refuses people outside the deal", async () => {
    await expect(getBoard(users.outsider.id, id, TODAY)).rejects.toThrow(AccessDeniedError);
    await expect(setActivityProgress(users.outsider.id, id, activityId, { progress: "DONE", note: "" })).rejects.toThrow(AccessDeniedError);
  });
});

describe("moving cards", () => {
  it("moves an activity, records it in the history and leaves the plan's approval fingerprint alone", async () => {
    const before = (await planContent(id)).hash;
    await expect(setActivityProgress(users.im.id, id, activityId, { progress: "BLOCKED", note: " " })).rejects.toThrow(/what is blocking/);
    await setActivityProgress(users.im.id, id, activityId, { progress: "BLOCKED", note: "Waiting for the bank" });
    expect(await activity()).toMatchObject({ column: "IN_PROGRESS", blocked: true, detail: "A-001 · Blocked: Waiting for the bank" });
    await setActivityProgress(users.pd.id, id, activityId, { progress: "DONE", note: "" });
    expect(await activity()).toMatchObject({ column: "DONE", blocked: false, overdue: false });
    expect((await planContent(id)).hash).toBe(before);

    const history = (await getRecordHistory(id, "activity", activityId)).filter((h) => h.label === "Activity progress changed");
    expect(history.map((h) => [h.who, h.detail])).toEqual([
      ["Test im", "A-001 Agree payroll cover · NOT_STARTED → BLOCKED · Reason: Waiting for the bank"],
      ["Test pd", "A-001 Agree payroll cover · BLOCKED → DONE"],
    ]);
  });

  it("lets only Integration Managers and Portfolio Directors move cards", async () => {
    expect((await activity(users.lead.id))?.move).toBeNull();
    await expect(setActivityProgress(users.lead.id, id, activityId, { progress: "DONE", note: "" })).rejects.toThrow(AccessDeniedError);
  });

  it("keeps the evidence rule for critical Day 1 items", async () => {
    await startReadinessChecklist(users.im.id, id);
    const item = await db.readinessItem.findFirstOrThrow({ where: { acquisitionId: id, critical: true } });
    await expect(moveReadinessItem(users.im.id, id, item.id, { status: "READY", note: "" })).rejects.toThrow(/evidence/);
    await moveReadinessItem(users.im.id, id, item.id, { status: "IN_PROGRESS", note: "" });
    await db.readinessItem.update({ where: { id: item.id }, data: { evidence: "Bank letter, 1 March" } });
    await moveReadinessItem(users.im.id, id, item.id, { status: "READY", note: "" });
    expect(await find(users.im.id, `readiness-${item.id}`)).toMatchObject({ column: "DONE" });
    expect((await db.readinessItem.findUniqueOrThrow({ where: { id: item.id } })).evidence).toBe("Bank letter, 1 March");
    await expect(moveReadinessItem(users.lead.id, id, item.id, { status: "BLOCKED", note: "x" })).rejects.toThrow(AccessDeniedError);
  });
});

describe("named owners", () => {
  it("lets a functional lead move the work assigned to them, and nothing else", async () => {
    const hash = (await planContent(id)).hash;
    await assignOwner(users.im.id, id, "activity", activityId, users.lead.id);
    expect((await planContent(id)).hash).toBe(hash);
    expect(await activity(users.lead.id)).toMatchObject({ owners: ["Test lead", "HR lead"], mine: true, assign: null, move: { type: "activity" } });
    expect(await activity()).toMatchObject({ mine: false, assign: { ownerId: users.lead.id } });

    const other = await addActivity(users.im.id, id, { title: "Another", workstream: "WS02", startDay: 0, durationDays: 5, priority: "NORMAL", successCriteria: "Done" });
    await expect(setActivityProgress(users.lead.id, id, other.id, { progress: "DONE", note: "" })).rejects.toThrow(AccessDeniedError);
    await setActivityProgress(users.lead.id, id, activityId, { progress: "IN_PROGRESS", note: "" });
    expect(await activity()).toMatchObject({ column: "IN_PROGRESS" });

    await startReadinessChecklist(users.im.id, id);
    const [item, unassigned] = await db.readinessItem.findMany({ where: { acquisitionId: id, critical: true } });
    await assignOwner(users.im.id, id, "readiness", item.id, users.lead.id);
    await moveReadinessItem(users.lead.id, id, item.id, { status: "IN_PROGRESS", note: "" });
    await expect(moveReadinessItem(users.lead.id, id, item.id, { status: "READY", note: "" })).rejects.toThrow(/evidence/);
    await expect(moveReadinessItem(users.lead.id, id, unassigned.id, { status: "IN_PROGRESS", note: "" })).rejects.toThrow(AccessDeniedError);
  });

  it("only editors name owners, and only people who can work on the deal can be named", async () => {
    await expect(assignOwner(users.lead.id, id, "activity", activityId, users.lead.id)).rejects.toThrow(AccessDeniedError);
    await expect(assignOwner(users.im.id, id, "activity", activityId, users.outsider.id)).rejects.toThrow(/Choose a team member/);
    // Acquired leadership whose access hasn't been released can't open the deal, so can't be given work.
    await addMember(users.im.id, id, users.target.id, "ACQUIRED_LEADERSHIP");
    await expect(assignOwner(users.im.id, id, "activity", activityId, users.target.id)).rejects.toThrow(/Choose a team member/);
    expect((await getBoard(users.im.id, id, TODAY)).people.map((p) => p.name)).toEqual(["Test im", "Test lead", "Test pd"]);
    expect((await getBoard(users.lead.id, id, TODAY)).people).toEqual([]);
  });

  it("puts assigned work in My actions until it is done, and not while the deal is on hold", async () => {
    const mine = async () => (await getMyActions(users.lead.id)).map((a) => [a.text, a.due?.toISOString().slice(0, 10)]);
    await assignOwner(users.im.id, id, "activity", activityId, users.lead.id);
    expect(await mine()).toEqual([["Finish 1 piece of work assigned to you", "2027-03-05"]]);
    await db.acquisition.update({ where: { id }, data: { stage: "ON_HOLD" } });
    expect(await mine()).toEqual([]);
    await db.acquisition.update({ where: { id }, data: { stage: "SPA_SIGNED" } });
    await setActivityProgress(users.lead.id, id, activityId, { progress: "DONE", note: "" });
    expect(await mine()).toEqual([]);
  });

  it("clears the owner when they leave the deal or become a viewer, and records assignments", async () => {
    const owner = async () => (await db.activity.findUniqueOrThrow({ where: { id: activityId } })).ownerId;
    await assignOwner(users.im.id, id, "activity", activityId, users.lead.id);
    await changeRole(users.im.id, id, users.lead.id, "VIEWER");
    expect(await owner()).toBeNull();
    await changeRole(users.im.id, id, users.lead.id, "FUNCTIONAL_LEAD");
    await assignOwner(users.im.id, id, "activity", activityId, users.lead.id);
    await removeMember(users.im.id, id, users.lead.id);
    expect(await owner()).toBeNull();
    const details = (await getRecordHistory(id, "activity", activityId)).filter((h) => h.label === "Activity owner changed").map((h) => h.detail);
    expect(details).toEqual(["Agree payroll cover · Nobody → Test lead", "Agree payroll cover · Nobody → Test lead"]);
  });
});
