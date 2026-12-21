import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { PlanningError } from "@/modules/planning/errors";
import { addMandateFromLibrary, addMandateItem, decideMandateItem, decideTomDecision, editMandateItem, proposeTomDecision } from "@/modules/planning/mandate";
import { addActivity, addDependency, editActivity, generateActivities, removeActivity, removeDependency } from "@/modules/planning/plan";
import { changeCompletionDate } from "@/modules/planning/stages";
import { getIntegration } from "@/modules/planning/queries";
import { AccessDeniedError } from "@/security/access";
import { resetDatabase } from "../support/fixtures";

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

/** An approved High risk, as if a person had approved it in Business Analysis. */
async function approvedRisk(title = "Unpatched payroll servers", urgency = 4) {
  return db.risk.create({
    data: { acquisitionId, workstream: "WS07", title, description: "d", consequence: "c", impactTechnology: 5, likelihood: 4, urgency, confidence: "MEDIUM", mitigation: "Patch and monitor.", ownerRole: "Head of IT", status: "APPROVED" },
  });
}

const activityInput = { title: "Set up payroll parallel run", workstream: "WS04", startDay: 10, durationDays: 20, priority: "HIGH" as const, successCriteria: "Two clean parallel runs." };

describe("mandate (FR-09): proposed by the team, approved only by a Portfolio Director", () => {
  it("copies starter items from the library once, as proposals", async () => {
    expect(await addMandateFromLibrary(users.im.id, acquisitionId, ["MAN-01", "MAN-06"])).toBe(2);
    expect(await addMandateFromLibrary(users.im.id, acquisitionId, ["MAN-01"])).toBe(0);
    const items = await db.mandateItem.findMany({ where: { acquisitionId } });
    expect(items.map((i) => i.status)).toEqual(["PROPOSED", "PROPOSED"]);
  });

  it("refuses approval by an Integration Manager", async () => {
    const item = await addMandateItem(users.im.id, acquisitionId, { kind: "MANDATORY", workstream: "WS02", text: "Use group bank." });
    await expect(decideMandateItem(users.im.id, acquisitionId, item.id, "APPROVED")).rejects.toThrow(AccessDeniedError);
    await decideMandateItem(users.pd.id, acquisitionId, item.id, "APPROVED");
    await expect(decideMandateItem(users.pd.id, acquisitionId, item.id, "APPROVED")).rejects.toThrow(PlanningError);
    expect(await db.auditEvent.count({ where: { action: "mandate.approved", entityId: item.id, actorId: users.pd.id } })).toBe(1);
  });

  it("only lets proposed items be edited, and needs a reason to reject", async () => {
    const item = await addMandateItem(users.im.id, acquisitionId, { kind: "EXPECTATION", workstream: "WS05", text: "Keep brand." });
    await editMandateItem(users.im.id, acquisitionId, item.id, { kind: "EXPECTATION", workstream: "WS05", text: "Keep the brand." });
    await expect(decideMandateItem(users.pd.id, acquisitionId, item.id, "REJECTED", " ")).rejects.toThrow(/reason/);
    await decideMandateItem(users.pd.id, acquisitionId, item.id, "REJECTED", "Not needed");
    await expect(editMandateItem(users.im.id, acquisitionId, item.id, { kind: "EXPECTATION", workstream: "WS05", text: "x" })).rejects.toThrow(PlanningError);
  });
});

describe("operating model (FR-19)", () => {
  const tom = { workstream: "WS02", approach: "ALIGN" as const, decisionRights: "Local FD; group CFO for spend over £50k", reportingLine: "FD to group CFO", rationale: "Group reporting needs one finance process." };

  it("replaces a waiting proposal and supersedes the old decision on approval", async () => {
    const first = await proposeTomDecision(users.im.id, acquisitionId, tom);
    expect(await proposeTomDecision(users.im.id, acquisitionId, { ...tom, rationale: "Edited." })).toBe(first);
    await decideTomDecision(users.pd.id, acquisitionId, first, "APPROVED");
    const second = await proposeTomDecision(users.im.id, acquisitionId, { ...tom, approach: "RETAIN" });
    await expect(decideTomDecision(users.im.id, acquisitionId, second, "APPROVED")).rejects.toThrow(AccessDeniedError);
    await decideTomDecision(users.pd.id, acquisitionId, second, "APPROVED");
    const rows = await db.tomDecision.findMany({ where: { acquisitionId }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.approach, r.status])).toEqual([["ALIGN", "SUPERSEDED"], ["RETAIN", "APPROVED"]]);
  });
});

describe("100-day plan (FR-10)", () => {
  it("generates activities from approved records only, with traceability", async () => {
    const risk = await approvedRisk();
    await db.risk.create({ data: { acquisitionId, workstream: "WS07", title: "Proposed only", description: "d", consequence: "c", impactTechnology: 5, likelihood: 5, urgency: 5, confidence: "LOW", mitigation: "m" } });
    const item = await addMandateItem(users.im.id, acquisitionId, { kind: "MANDATORY", workstream: "WS02", text: "Monthly accounts in group format." });
    await addMandateItem(users.im.id, acquisitionId, { kind: "MANDATORY", workstream: "WS02", text: "Not approved yet." });
    await decideMandateItem(users.pd.id, acquisitionId, item.id, "APPROVED");

    const result = await generateActivities(users.im.id, acquisitionId);
    expect(result).toMatchObject({ added: 6, updated: 0, flagged: 0 }); // 4 standard + 1 risk + 1 mandate
    const view = await getIntegration(users.im.id, acquisitionId);
    expect(view.plan.map((a) => a.ref)).toEqual(expect.arrayContaining(["A-001", "A-006"]));
    const mitigation = view.plan.find((a) => a.sourceType === "RISK")!;
    expect(mitigation).toMatchObject({ sourceId: risk.id, ruleKey: "RISK-MITIGATE", title: "Mitigate risk: Unpatched payroll servers", origin: "GENERATED" });
    expect(view.plan.some((a) => a.title.includes("Not approved yet") || a.title.includes("Proposed only"))).toBe(false);
  });

  it("keeps people's edits and manual activities on regeneration, and flags activities whose record no longer qualifies", async () => {
    const risk = await approvedRisk();
    const other = await approvedRisk("Founder holds all admin passwords");
    await generateActivities(users.im.id, acquisitionId);
    const [mine, theirs] = await Promise.all([
      db.activity.findFirstOrThrow({ where: { sourceId: risk.id } }),
      db.activity.findFirstOrThrow({ where: { sourceId: other.id } }),
    ]);
    await editActivity(users.im.id, acquisitionId, mine.id, { ...activityInput, title: "Patch payroll servers (edited)", workstream: "WS07" });
    const manual = await addActivity(users.im.id, acquisitionId, activityInput);

    await db.risk.update({ where: { id: other.id }, data: { status: "REJECTED" } });
    const again = await generateActivities(users.im.id, acquisitionId);
    expect(again).toMatchObject({ added: 0, keptEdits: 1, flagged: 1 });

    const after = await db.activity.findMany({ where: { acquisitionId } });
    expect(after.find((a) => a.id === mine.id)).toMatchObject({ title: "Patch payroll servers (edited)", editedByPerson: true, startDay: 10 });
    expect(after.find((a) => a.id === theirs.id)).toMatchObject({ sourceNoLongerApplies: true, removed: false });
    expect(after.find((a) => a.id === manual.id)).toMatchObject({ origin: "MANUAL", ref: "A-007" });
  });

  it("refuses dependency loops and reports schedule conflicts", async () => {
    const a = await addActivity(users.im.id, acquisitionId, { ...activityInput, title: "A", startDay: 1, durationDays: 10 });
    const b = await addActivity(users.im.id, acquisitionId, { ...activityInput, title: "B", startDay: 5, durationDays: 10 });
    const c = await addActivity(users.im.id, acquisitionId, { ...activityInput, title: "C", startDay: 30, durationDays: 10 });

    const conflicts = await addDependency(users.im.id, acquisitionId, b.id, a.id); // B starts day 5, A ends day 10
    expect(conflicts).toEqual([{ dependentId: b.id, prerequisiteId: a.id, startsOn: 5, prerequisiteEnds: 10 }]);
    expect(await addDependency(users.im.id, acquisitionId, c.id, b.id)).toEqual([]);
    await expect(addDependency(users.im.id, acquisitionId, a.id, c.id)).rejects.toThrow(/loop: A-003 already depends/);
    await expect(addDependency(users.im.id, acquisitionId, a.id, a.id)).rejects.toThrow(PlanningError);

    // Moving B after A clears the conflict.
    expect(await editActivity(users.im.id, acquisitionId, b.id, { ...activityInput, title: "B", startDay: 11, durationDays: 10 })).toEqual([]);
    const view = await getIntegration(users.im.id, acquisitionId);
    expect(view.conflicts).toBe(0);
    const dep = view.plan.find((x) => x.id === c.id)!.prerequisites[0];
    await removeDependency(users.im.id, acquisitionId, dep.dependencyId);
    expect(await db.activityDependency.count()).toBe(1);
  });

  it("only lets a Portfolio Director remove a mandatory activity, and drops its dependencies", async () => {
    await generateActivities(users.im.id, acquisitionId);
    const kickoff = await db.activity.findFirstOrThrow({ where: { acquisitionId, ruleKey: "STD-KICKOFF" } });
    const comms = await db.activity.findFirstOrThrow({ where: { acquisitionId, ruleKey: "STD-DAY1-COMMS" } });
    await addDependency(users.im.id, acquisitionId, comms.id, kickoff.id);
    await expect(removeActivity(users.im.id, acquisitionId, kickoff.id, "Not needed")).rejects.toThrow(/Portfolio Director/);
    await removeActivity(users.pd.id, acquisitionId, kickoff.id, "Kick-off already held");
    expect(await db.activityDependency.count()).toBe(0);
    // Regenerating doesn't bring a removed activity back.
    await generateActivities(users.im.id, acquisitionId);
    const view = await getIntegration(users.im.id, acquisitionId);
    expect(view.plan.some((a) => a.ruleKey === "STD-KICKOFF")).toBe(false);
  });

  it("checks activity input and works out dates from the completion date", async () => {
    await expect(addActivity(users.im.id, acquisitionId, { ...activityInput, durationDays: 0 })).rejects.toThrow(/duration/);
    await expect(addActivity(users.im.id, acquisitionId, { ...activityInput, workstream: "WS99" })).rejects.toThrow(/workstream/);
    const a = await addActivity(users.im.id, acquisitionId, activityInput);
    expect(a.phase).toBe("DAYS_1_30");

    expect((await getIntegration(users.im.id, acquisitionId)).plan[0].startDate).toBeNull();
    await changeCompletionDate(users.im.id, acquisitionId, new Date("2027-03-31"), "Expected completion");
    const row = (await getIntegration(users.im.id, acquisitionId)).plan[0];
    expect(row.startDate!.toISOString().slice(0, 10)).toBe("2027-04-10");
    expect(row.endDate!.toISOString().slice(0, 10)).toBe("2027-04-29");
  });

  it("hides the plan from non-members and stops viewers from changing it", async () => {
    await expect(getIntegration(users.outsider.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
    await db.acquisitionMember.create({ data: { acquisitionId, userId: users.outsider.id, role: "VIEWER" } });
    await getIntegration(users.outsider.id, acquisitionId);
    await expect(generateActivities(users.outsider.id, acquisitionId)).rejects.toThrow(AccessDeniedError);
    await expect(addActivity(users.outsider.id, acquisitionId, activityInput)).rejects.toThrow(AccessDeniedError);
  });

  it("writes an audit event for every change", async () => {
    const a = await addActivity(users.im.id, acquisitionId, activityInput);
    await editActivity(users.im.id, acquisitionId, a.id, { ...activityInput, durationDays: 25 });
    await generateActivities(users.im.id, acquisitionId);
    await removeActivity(users.im.id, acquisitionId, a.id, "Duplicate");
    const actions = (await db.auditEvent.findMany({ where: { acquisitionId, action: { not: "acquisition.created" } }, orderBy: { createdAt: "asc" } })).map((e) => e.action);
    expect(actions).toEqual(["activity.added", "activity.edited", "plan.generated", "activity.removed"]);
  });
});
