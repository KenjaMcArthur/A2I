import { describe, expect, it } from "vitest";
import { dayToDate, endDay, scheduleConflicts, wouldCreateCycle } from "@/modules/planning/dependencies";
import { fillTemplate, generatePlan, maturityGap, obligationEndDay, riskNeedsActivity, type ApprovedRisk, type PlanInputs } from "@/modules/planning/generate";
import { evaluateGates, type GateInputs } from "@/modules/planning/gates";
import { criticalGaps, isResolved, readinessSummary } from "@/modules/planning/readiness";
import { MANDATE_LIBRARY, PHASES, RULES, phaseForDay } from "@/modules/planning/library";

const noImpacts = { impactFinancial: null, impactOperational: null, impactLegal: null, impactTechnology: null, impactReputation: null, impactPeople: null, impactStrategic: null };
const risk = (over: Partial<ApprovedRisk>): ApprovedRisk => ({
  id: "r1",
  workstream: "WS07",
  title: "Unpatched servers.",
  mitigation: "Patch within 30 days.",
  ownerRole: "Head of IT",
  likelihood: 4,
  urgency: 3,
  ...noImpacts,
  impactTechnology: 5,
  ...over,
});
const empty: PlanInputs = { risks: [], maturity: [], objectives: [], mandate: [], tom: [] };

describe("planning library", () => {
  it("has phases that run without gaps from day -30 to day 100", () => {
    for (let i = 1; i < PHASES.length; i++) expect(PHASES[i].from).toBe(PHASES[i - 1].to + 1);
    expect(PHASES[0].from).toBe(-30);
    expect(PHASES.at(-1)!.to).toBe(100);
  });

  it("puts each day in the right phase", () => {
    expect(phaseForDay(-45)).toBe("PRE_CLOSE");
    expect(phaseForDay(-1)).toBe("PRE_CLOSE");
    expect(phaseForDay(0)).toBe("DAY_1");
    expect(phaseForDay(30)).toBe("DAYS_1_30");
    expect(phaseForDay(31)).toBe("DAYS_31_60");
    expect(phaseForDay(100)).toBe("DAYS_61_100");
    expect(phaseForDay(140)).toBe("DAYS_61_100");
  });

  it("has unique rule keys and unique mandate keys", () => {
    expect(new Set(RULES.map((r) => r.key)).size).toBe(RULES.length);
    expect(new Set(MANDATE_LIBRARY.map((m) => m.key)).size).toBe(MANDATE_LIBRARY.length);
  });
});

describe("dependencies (PRD section 5: invalid and circular dependencies)", () => {
  it("refuses an activity depending on itself", () => {
    expect(wouldCreateCycle([], "a", "a")).toBe(true);
  });

  it("refuses a direct loop", () => {
    expect(wouldCreateCycle([{ dependentId: "b", prerequisiteId: "a" }], "a", "b")).toBe(true);
  });

  it("refuses a longer loop (a needs c, c needs b, b needs a)", () => {
    const edges = [
      { dependentId: "b", prerequisiteId: "a" },
      { dependentId: "c", prerequisiteId: "b" },
    ];
    expect(wouldCreateCycle(edges, "a", "c")).toBe(true);
  });

  it("allows a diamond, which is not a loop", () => {
    const edges = [
      { dependentId: "b", prerequisiteId: "a" },
      { dependentId: "c", prerequisiteId: "a" },
      { dependentId: "d", prerequisiteId: "b" },
    ];
    expect(wouldCreateCycle(edges, "d", "c")).toBe(false);
  });

  it("counts a 1-day activity as ending the day it starts", () => {
    expect(endDay({ id: "x", startDay: 5, durationDays: 1 })).toBe(5);
    expect(endDay({ id: "x", startDay: 5, durationDays: 10 })).toBe(14);
  });

  it("flags an activity that starts before its prerequisite has finished", () => {
    const acts = [
      { id: "pre", startDay: 1, durationDays: 30 }, // ends day 30
      { id: "ok", startDay: 31, durationDays: 5 },
      { id: "early", startDay: 30, durationDays: 5 },
    ];
    const conflicts = scheduleConflicts(acts, [
      { dependentId: "ok", prerequisiteId: "pre" },
      { dependentId: "early", prerequisiteId: "pre" },
    ]);
    expect(conflicts).toEqual([{ dependentId: "early", prerequisiteId: "pre", startsOn: 30, prerequisiteEnds: 30 }]);
  });

  it("turns plan days into calendar dates from the completion date, without time-zone drift", () => {
    const completion = new Date("2027-03-31T23:30:00Z");
    expect(dayToDate(completion, 0).toISOString().slice(0, 10)).toBe("2027-03-31");
    expect(dayToDate(completion, 1).toISOString().slice(0, 10)).toBe("2027-04-01");
    expect(dayToDate(completion, -21).toISOString().slice(0, 10)).toBe("2027-03-10");
    expect(dayToDate(completion, 100).toISOString().slice(0, 10)).toBe("2027-07-09");
  });
});

describe("plan generation (deterministic rules, no AI)", () => {
  it("fills templates and leaves no braces behind", () => {
    expect(fillTemplate("Raise {name} from {current} to {target}", { name: "Security", current: "Unknown", target: 3 })).toBe("Raise Security from Unknown to 3");
    expect(fillTemplate("A {missing} B", {})).toBe("A B");
  });

  it("gives every plan the standard activities, even with nothing approved", () => {
    const plan = generatePlan(empty);
    expect(plan.map((a) => a.ruleKey)).toEqual(["STD-KICKOFF", "STD-DAY1-COMMS", "STD-REVIEW-30", "STD-REVIEW-100"]);
    expect(plan.every((a) => a.sourceId === "ALWAYS" && a.mandatory)).toBe(true);
  });

  it("plans mitigation for High or escalated risks only", () => {
    expect(riskNeedsActivity(risk({ likelihood: 4 }))).toBe(true); // 4 x 5 = 20, High
    expect(riskNeedsActivity(risk({ likelihood: 2, urgency: 3 }))).toBe(false); // 10, Medium
    expect(riskNeedsActivity(risk({ likelihood: 2, urgency: 5 }))).toBe(true); // Medium but urgency 5 escalates
  });

  it("times risk mitigation by urgency: urgency 5 starts before completion", () => {
    const plan = generatePlan({ ...empty, risks: [risk({ id: "u5", urgency: 5 }), risk({ id: "u3", urgency: 3 })] });
    const byId = Object.fromEntries(plan.filter((a) => a.sourceType === "RISK").map((a) => [a.sourceId, a]));
    expect(byId.u5.phase).toBe("PRE_CLOSE");
    expect(byId.u5.startDay).toBe(-30);
    expect(byId.u3.phase).toBe("DAYS_1_30");
    expect(byId.u3.startDay).toBe(1);
    expect(byId.u3.title).toBe("Mitigate risk: Unpatched servers");
    expect(byId.u3.description).toBe("Patch within 30 days.");
    expect(byId.u3.ownerRole).toBe("Head of IT");
    expect(byId.u3.workstream).toBe("WS07");
  });

  it("plans maturity work only where the approved target is above the current level, or the level is Unknown", () => {
    const m = (id: string, currentLevel: number | null, targetLevel: number | null) => ({ id, workstream: "WS07", currentLevel, targetLevel, rationale: "Policies exist.", targetReason: "Group standard." });
    expect(maturityGap(m("a", 2, 2))).toBeNull();
    expect(maturityGap(m("a", 2, null))).toBeNull();
    expect(maturityGap(m("a", 1, 5))).toBe("3");
    expect(maturityGap(m("a", null, 3))).toBe("unknown");

    const plan = generatePlan({ ...empty, maturity: [m("same", 3, 3), m("gap1", 2, 3), m("unk", null, 3)] });
    const maturity = plan.filter((a) => a.sourceType === "MATURITY");
    expect(maturity.map((a) => a.sourceId).sort()).toEqual(["gap1", "unk"]);
    const gap1 = maturity.find((a) => a.sourceId === "gap1")!;
    expect(gap1.phase).toBe("DAYS_61_100");
    expect(gap1.startDay).toBe(61);
    expect(gap1.title).toMatch(/from 2 to 3$/);
    expect(maturity.find((a) => a.sourceId === "unk")!.title).toMatch(/from Unknown to 3$/);
  });

  it("turns approved MANDATORY mandate items into activities, but not expectations", () => {
    const plan = generatePlan({
      ...empty,
      mandate: [
        { id: "m1", kind: "MANDATORY", workstream: "WS02", text: "Monthly accounts in group format." },
        { id: "m2", kind: "EXPECTATION", workstream: "WS05", text: "Keep the brand." },
      ],
    });
    const mandate = plan.filter((a) => a.sourceType === "MANDATE");
    expect(mandate).toHaveLength(1);
    expect(mandate[0].title).toBe("Deliver mandate: Monthly accounts in group format");
    expect(mandate[0].mandatory).toBe(true);
  });

  it("creates no activity for a function the operating model retains as it is", () => {
    const tom = (id: string, approach: "RETAIN" | "ALIGN" | "ASSESS" | "DEVELOP") => ({ id, workstream: "WS02", approach, decisionRights: "CFO approves", rationale: "Because." });
    const plan = generatePlan({ ...empty, tom: [tom("keep", "RETAIN"), tom("align", "ALIGN"), tom("dev", "DEVELOP")] });
    expect(plan.filter((a) => a.sourceType === "TOM").map((a) => a.ruleKey).sort()).toEqual(["TOM-ALIGN", "TOM-DEVELOP"]);
  });

  it("gives the same plan in the same order for the same inputs", () => {
    const inputs: PlanInputs = {
      ...empty,
      risks: [risk({ id: "r2", urgency: 4 }), risk({ id: "r1", urgency: 4 })],
      objectives: [{ id: "o1", title: "NRR to 106%", detail: "Upsell modules.", successMeasure: "NRR 106% by FY2027" }],
    };
    const a = generatePlan(inputs);
    const b = generatePlan({ ...inputs, risks: [...inputs.risks].reverse() });
    expect(b).toEqual(a);
    for (const act of a) {
      expect(`${act.title} ${act.description ?? ""} ${act.successCriteria} ${act.ownerRole}`).not.toMatch(/[{}]/);
      expect(act.startDay + act.durationDays - 1).toBeLessThanOrEqual(130);
    }
  });
});

describe("obligations in the plan engine", () => {
  const ob = (over: Partial<import("@/modules/planning/generate").ApprovedObligation>) => ({
    id: "o1", kind: "POST_CLOSE" as const, title: "Replace guarantee.", detail: "Replace it.", workstream: "WS01", discretionary: false, deadlineText: "Within 30 days after Completion", dueDay: 30, ownerRole: null, ...over,
  });

  it("ends the activity on the deadline, or the default for its kind, kept inside the plan window", () => {
    expect(obligationEndDay({ kind: "POST_CLOSE", dueDay: 30 })).toBe(30);
    expect(obligationEndDay({ kind: "CONDITION_PRECEDENT", dueDay: null })).toBe(-1);
    expect(obligationEndDay({ kind: "COMMITMENT", dueDay: null })).toBe(100);
    expect(obligationEndDay({ kind: "COMMITMENT", dueDay: 360 })).toBe(100);
    expect(obligationEndDay({ kind: "PRE_CLOSE", dueDay: -60 })).toBe(-30);
  });

  it("plans mandatory obligations only", () => {
    const plan = generatePlan({ ...empty, obligations: [ob({}), ob({ id: "o2", discretionary: true })] });
    const acts = plan.filter((a) => a.sourceType === "OBLIGATION");
    expect(acts).toHaveLength(1);
    expect(acts[0]).toMatchObject({ startDay: 17, durationDays: 14, title: "Meet obligation: Replace guarantee", priority: "CRITICAL", mandatory: true });
  });
});

describe("key roles and retention in the plan engine (D-34)", () => {
  const cto = { id: "k1", title: "Chief Technology Officer", workstream: "WS08", critical: true, standIn: null, leavesAfterMonths: 9, handoverMonths: 6 };
  const people = (over: object) => generatePlan({ ...empty, keyRoles: [{ ...cto, ...over }] }).filter((a) => a.sourceType === "KEY_ROLE");

  it("plans a stand-in and a six-month handover, and never says who may leave", () => {
    const acts = people({});
    expect(acts.map((a) => a.title)).toEqual(["Name a stand-in for Chief Technology Officer", "Chief Technology Officer and stand-in work side by side for 6 months"]);
    expect(acts[1]).toMatchObject({ startDay: 15, durationDays: 180, ownerRole: "HR lead", workstream: "WS08" });
    expect(JSON.stringify(acts)).not.toMatch(/leav|9 month|resign/i);
  });

  it("keeps the handover once a stand-in is named, and starts it earlier when time is short", () => {
    expect(people({ standIn: "Head of cloud engineering" }).map((a) => a.ruleKey)).toEqual(["KEY-ROLE-HANDOVER"]);
    expect(people({ standIn: "x", leavesAfterMonths: 6 })[0].startDay).toBe(1);
    expect(people({ standIn: "x", leavesAfterMonths: 2 })[0].startDay).toBe(1); // too late already: flagged on the People page
  });

  it("plans nothing for a role that is neither critical nor changing hands", () => {
    expect(people({ critical: false, leavesAfterMonths: null })).toEqual([]);
  });

  it("adds the total cost of an approved offer, with a neutral title", () => {
    const [a] = generatePlan({ ...empty, retention: [{ id: "p1", totalCostGbp: 60_000 }] }).filter((x) => x.sourceType === "RETENTION");
    expect(a).toMatchObject({ costGbp: 60_000, workstream: "WS04", title: "Put the agreed team continuity arrangements in place" });
  });
});

describe("Day 1 readiness summary", () => {
  const item = (over: Partial<{ critical: boolean; status: "READY" | "NOT_APPLICABLE" | "IN_PROGRESS" | "BLOCKED"; evidence: string | null }>) => ({
    critical: true, status: "IN_PROGRESS" as const, ownerRole: "IT", evidence: null, escalation: null, ...over,
  });

  it("counts a critical item as resolved only when ready with evidence, or not applicable", () => {
    expect(isResolved(item({ status: "READY" }))).toBe(false);
    expect(isResolved(item({ status: "READY", evidence: "Signed" }))).toBe(true);
    expect(isResolved(item({ critical: false, status: "READY" }))).toBe(true);
    expect(isResolved(item({ status: "NOT_APPLICABLE" }))).toBe(true);
    expect(readinessSummary([item({ status: "READY", evidence: "x" }), item({}), item({ status: "BLOCKED" })])).toMatchObject({ total: 3, resolved: 1, percent: 33, criticalOpen: 2, blocked: 1 });
    expect(readinessSummary([]).percent).toBeNull();
  });

  it("lists what a critical item still lacks", () => {
    expect(criticalGaps(item({}))).toEqual(["escalation route", "evidence"]);
    expect(criticalGaps(item({ critical: false }))).toEqual([]);
  });
});

describe("approval gates", () => {
  const passing: GateInputs = {
    ddStarted: true,
    ddCriticalOpen: [],
    readinessStarted: true,
    readinessCriticalOpen: [],
    employmentChecksOpen: false,
    risksAwaitingReview: 0,
    seriousRisks: [{ title: "R1", accepted: false, hasActivity: true }],
    required: [{ kind: "Objective", title: "O1", hasActivity: true }],
    flaggedActivities: [],
    activities: [{ ref: "A-001", ownerRole: "IM", successCriteria: "Done", effortDays: 5 }],
    envelopeApproval: { current: true },
    completionSet: true,
    conflicts: 0,
    dateChangeWaiting: false,
    approvalCurrent: false,
    investmentCase: { locked: true, undecided: false, unchecked: false },
  };

  it("has nine gates; only the approval fails when everything else is in place", () => {
    const gates = evaluateGates(passing);
    expect(gates.map((g) => g.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(gates.filter((g) => !g.passed).map((g) => g.key)).toEqual(["pd-approval"]);
    expect(evaluateGates({ ...passing, approvalCurrent: true }).every((g) => g.passed)).toBe(true);
  });

  it("gate 8 needs a locked case and an answer for a broken assumption, and says nothing about either in detail", () => {
    const gate8 = (investmentCase: GateInputs["investmentCase"]) => evaluateGates({ ...passing, investmentCase })[7];
    expect(gate8({ locked: false, undecided: false, unchecked: false })).toMatchObject({ key: "investment-case", passed: false, problems: [expect.stringContaining("isn't locked yet")] });
    expect(gate8({ locked: true, undecided: true, unchecked: false }).problems).toEqual(["The investment case has a point waiting for the Portfolio Director's decision."]);
    // Unchecked assumptions are pointed out but don't stop approval.
    expect(gate8({ locked: true, undecided: false, unchecked: true })).toMatchObject({ passed: true, notes: [expect.stringContaining("haven't been checked")] });
  });

  it("fails gate 1 while employment checks are open, without giving a count", () => {
    expect(evaluateGates({ ...passing, employmentChecksOpen: true })[0].problems).toEqual(["The employment checks aren't finished. The HR lead has the details."]);
  });

  it("explains each failure", () => {
    const gates = evaluateGates({
      ...passing,
      ddCriticalOpen: ["WS07-01"],
      seriousRisks: [{ title: "R1", accepted: false, hasActivity: false }, { title: "R2", accepted: true, hasActivity: false }],
      required: [{ kind: "Mandate", title: "Group reporting", hasActivity: false }],
      activities: [{ ref: "A-001", ownerRole: " ", successCriteria: "", effortDays: null }],
      envelopeApproval: null,
      conflicts: 2,
    });
    const byKey = Object.fromEntries(gates.map((g) => [g.key, g.problems]));
    expect(byKey["critical-gaps"]).toEqual(["1 critical due diligence question is not closed: WS07-01"]);
    expect(byKey.risks).toEqual(["High or escalated risks with neither a mitigation activity nor acceptance: R1"]);
    expect(byKey.mandatory).toEqual(["No activity yet for: Mandate: Group reporting"]);
    expect(byKey.owners).toEqual(["Activities without an owner: A-001"]);
    expect(byKey.dates).toEqual(["2 activities start before a prerequisite finishes."]);
    expect(byKey["success-criteria"]).toEqual(["Activities without success criteria: A-001"]);
    expect(byKey["cost-resource"]).toEqual(["Activities without an effort estimate: A-001", "The Portfolio Director hasn't approved the investment envelope (Value Creation)."]);
    expect(evaluateGates({ ...passing, envelopeApproval: { current: false } }).find((g) => g.key === "cost-resource")!.problems).toEqual([
      "The investment envelope has changed since the Portfolio Director approved it.",
    ]);
  });
});
