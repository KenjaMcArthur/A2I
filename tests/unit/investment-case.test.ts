import { describe, expect, it } from "vitest";
import { compareWithTarget } from "@/modules/finance";
import { assumptionState, caseChanges, caseHash, findDrift, investmentApproved, isOpen, latestFigure, mandateClash, showNumber, statementKey, type ApprovedFigure, type CaseStatement, type Judgement } from "@/modules/investment-case/drift";

const statement = (over: Partial<CaseStatement> = {}): CaseStatement => ({
  thesisItemId: "t1", kind: "ASSUMPTION", title: "Net revenue retention is 104%", detail: "d", successMeasure: null, reworded: false,
  fieldKey: "nrr_pct", unit: null, direction: "AT_LEAST", startValue: null, targetValue: 104, dueOn: null, ...over,
});
const figure = (value: number, period: string | null = "FY2026", fieldKey = "nrr_pct", approvedOrder = 1): ApprovedFigure => ({ fieldKey, value, period, approvedOrder });
const judged = statement({ title: "Founders stay 24 months", fieldKey: null, direction: null, targetValue: null });

describe("comparing a figure with a target", () => {
  it("reads minimums and maximums the right way round, and meets a target it equals", () => {
    expect(compareWithTarget(101, 104, "AT_LEAST")).toEqual({ met: false, gap: -3 });
    expect(compareWithTarget(104, 104, "AT_LEAST")).toEqual({ met: true, gap: 0 });
    expect(compareWithTarget(10, 8, "AT_MOST")).toEqual({ met: false, gap: 2 });
    expect(compareWithTarget(7.3, 7.5, "AT_MOST")).toEqual({ met: true, gap: -0.2 });
    expect(() => compareWithTarget(NaN, 1, "AT_MOST")).toThrow(RangeError);
  });

  it("uses the latest year, then the figure recorded last", () => {
    expect(latestFigure([figure(103, "FY2025", "nrr_pct", 9), figure(101, "FY2026")], "nrr_pct")?.value).toBe(101);
    expect(latestFigure([figure(20, "30 June 2026"), figure(21, "FY2026", "nrr_pct", 2)], "nrr_pct")?.value).toBe(21);
    expect(latestFigure([figure(5, null)], "nrr_pct")?.value).toBe(5);
    expect(latestFigure([], "nrr_pct")).toBeNull();
  });

  it("shows money, percentages and typed units", () => {
    expect([showNumber(1_394_000, "GBP"), showNumber(104, "%"), showNumber(8, "working days"), showNumber(640, null)]).toEqual(["£1,394,000", "104%", "8 working days", "640"]);
  });
});

describe("assumption status", () => {
  it("is Broken or Holding from the approved figure alone, and Not checked without one", () => {
    expect(assumptionState(statement(), [figure(101)], null)).toMatchObject({ status: "BROKEN", byCode: true, explanation: "Net revenue retention (NRR), FY2026: 101%, 3 percentage points below the assumption." });
    expect(assumptionState(statement(), [figure(104)], null)).toMatchObject({ status: "HOLDING", explanation: "Net revenue retention (NRR), FY2026: 104%, exactly as assumed." });
    expect(assumptionState(statement(), [], null).status).toBe("NOT_CHECKED");
  });

  it("ignores a person's judgement where code can compare", () => {
    const j: Judgement = { id: "c1", statementKey: statementKey(statement()), status: "HOLDING", evidenceStands: true };
    expect(assumptionState(statement(), [figure(101)], j).status).toBe("BROKEN");
  });

  it("keeps a judgement only while the wording and the evidence stand", () => {
    const j: Judgement = { id: "c1", statementKey: statementKey(judged), status: "BROKEN", evidenceStands: true };
    expect(assumptionState(judged, [], null).status).toBe("NOT_CHECKED");
    expect(assumptionState(judged, [], j)).toMatchObject({ status: "BROKEN", byCode: false });
    expect(assumptionState(judged, [], { ...j, evidenceStands: false }).status).toBe("NOT_CHECKED");
    expect(assumptionState({ ...judged, title: "Founders stay 12 months" }, [], j).status).toBe("NOT_CHECKED");
  });
});

describe("targets against the mandate", () => {
  const accounts = statement({ kind: "OBJECTIVE", title: "Bring monthly reporting up to standard", detail: "Meet the group's reporting standard.", successMeasure: "Monthly accounts within 8 working days, within six months of completion", fieldKey: null, unit: "working days", direction: "AT_MOST", targetValue: 8 });
  const mandate = (text: string) => [{ id: "m1", text }];

  it("flags a mandate item that asks for less than the target", () => {
    expect(mandateClash(accounts, mandate("Monthly management accounts in the group reporting format within 10 working days of month end."))).toMatchObject({ value: 10 });
  });

  it("doesn't flag one that is as strict or stricter, in another unit, or about something else", () => {
    expect(mandateClash(accounts, mandate("Monthly management accounts in the reporting format within 8 working days."))).toBeNull();
    expect(mandateClash(accounts, mandate("Monthly management accounts in the reporting format within 5 working days."))).toBeNull();
    expect(mandateClash(accounts, mandate("Monthly management accounts and reporting in place within 100 days."))).toBeNull();
    expect(mandateClash(accounts, mandate("Security incidents reported within 10 working days."))).toBeNull();
    expect(mandateClash({ ...accounts, targetValue: null }, mandate("Monthly accounts reporting within 10 working days."))).toBeNull();
  });
});

describe("drift list", () => {
  const objective = statement({ thesisItemId: "o1", kind: "OBJECTIVE", title: "Keep existing customers", fieldKey: null, direction: null, targetValue: null });
  const base = { assumptions: [], objectives: [objective], servedIds: new Set<string>(), planExists: true, mandate: [], work: [] };
  const broken = (value: number) => findDrift({ ...base, objectives: [], assumptions: [{ statement: statement(), state: assumptionState(statement(), [figure(value)], null) }] });

  it("lists an objective nothing serves, but only once a plan exists", () => {
    expect(findDrift(base).map((d) => d.kind)).toEqual(["NO_ACTIVITY"]);
    expect(findDrift({ ...base, planExists: false })).toEqual([]);
    expect(findDrift({ ...base, servedIds: new Set(["o1"]) })).toEqual([]);
  });

  it("asks again when the figure behind a broken assumption moves", () => {
    expect(broken(101)[0]).toMatchObject({ kind: "BROKEN_ASSUMPTION", serious: true });
    expect(broken(101)[0].key).toBe(broken(101)[0].key);
    expect(broken(99)[0].key).not.toBe(broken(101)[0].key);
    expect(broken(105)).toEqual([]);
  });

  it("lists unlinked work as a point to look at, not a serious one", () => {
    const work = [{ id: "a1", ref: "A-050", title: "New logo", type: "activity" as const, linked: false }, { id: "g1", ref: "G-01", title: "Linked", type: "initiative" as const, linked: true }];
    expect(findDrift({ ...base, objectives: [], work })).toMatchObject([{ kind: "UNLINKED_WORK", title: "A-050 New logo", serious: false, activityId: "a1" }]);
  });

  it("keeps a point open until it is answered, and until a changed case is locked", () => {
    expect([isOpen(null), isOpen({ choice: "CHANGE_CASE" }), isOpen({ choice: "ACCEPT" }), isOpen({ choice: "BACK_ON_PLAN" })]).toEqual([true, true, false, false]);
  });
});

describe("versions", () => {
  it("spots what a new version would add, change and remove", () => {
    const a = statement(), b = statement({ thesisItemId: "t2", title: "B" }), c = statement({ thesisItemId: "t3", title: "C" });
    const changes = caseChanges([a, b], [{ ...a, targetValue: 101 }, c]);
    expect([changes.added, changes.changed, changes.removed].map((x) => x.map((s) => s.thesisItemId))).toEqual([["t3"], ["t1"], ["t2"]]);
    expect(caseHash([a, b])).toBe(caseHash([b, a]));
    expect(caseHash([a, b])).not.toBe(caseHash([a, { ...b, targetValue: 1 }]));
  });

  it("can be locked from investment approval onwards, also after a hold", () => {
    expect(investmentApproved("DUE_DILIGENCE", ["LOI"])).toBe(false);
    expect(investmentApproved("INVESTMENT_APPROVAL", [])).toBe(true);
    expect(investmentApproved("SPA_SIGNED", [])).toBe(true);
    expect(investmentApproved("ON_HOLD", ["INVESTMENT_APPROVAL"])).toBe(true);
  });
});
