import { describe, expect, it } from "vitest";
import { benefitAgainstTarget } from "@/modules/finance";
import { addsUp, type Work } from "@/modules/investment-case/adds-up";
import type { CaseStatement } from "@/modules/investment-case/drift";
import { countedReadings, dueReviews, targetPosition, type Reading } from "@/modules/investment-case/reviews";

const target = (over: Partial<CaseStatement> = {}): CaseStatement => ({
  thesisItemId: "t1", kind: "OBJECTIVE", title: "Keep existing customers", detail: "", successMeasure: null, reworded: false,
  fieldKey: "grr_pct", unit: null, direction: "AT_LEAST", startValue: 89, targetValue: 92, dueOn: new Date("2028-06-30"), ...over,
});
const reading = (day: number, value: number, over: Partial<Reading> = {}): Reading => ({ thesisItemId: "t1", measure: "grr_pct", day, value, asOf: new Date("2027-03-01"), recordedAt: new Date("2027-03-02"), ...over });

describe("reviews after Day 1", () => {
  const completion = new Date("2027-01-01");
  it("opens at Day 30, 60 and 100 and at six months, and never after that", () => {
    const days = (today: string) => dueReviews(completion, true, new Date(today)).map((r) => r.day);
    expect(days("2027-01-29")).toEqual([]);
    expect(days("2027-01-30")).toEqual([30]);
    expect(days("2027-04-10")).toEqual([30, 60, 100]);
    expect(days("2030-01-01")).toEqual([30, 60, 100, 180]);
  });
  it("needs completion to be recorded", () => {
    expect(dueReviews(completion, false, new Date("2028-01-01"))).toEqual([]);
    expect(dueReviews(null, true, new Date("2028-01-01"))).toEqual([]);
  });
});

describe("where a target stands", () => {
  it("counts the last entry for each review, latest review first", () => {
    const late = { recordedAt: new Date("2027-05-01") };
    const rows = [reading(30, 88), reading(60, 90), reading(30, 89, late), reading(30, 7, { measure: "working days" }), reading(30, 1, { thesisItemId: "other" })];
    expect(countedReadings(target(), rows).map((r) => [r.day, r.value])).toEqual([[60, 90], [30, 89]]);
  });
  it("shows the gap in percentage points, and is missed only once the target date has come", () => {
    expect(targetPosition(target(), null).status).toBe("NO_FIGURE");
    expect(targetPosition(target(), reading(30, 90))).toEqual({ status: "NOT_YET", explanation: "90%, 2 percentage points below the target of at least 92%." });
    expect(targetPosition(target(), reading(180, 90, { asOf: new Date("2028-06-30") })).status).toBe("MISSED");
    expect(targetPosition(target(), reading(30, 92))).toEqual({ status: "REACHED", explanation: "92%, exactly the target of at least 92%." });
  });
  it("reads a maximum the other way round", () => {
    const days = target({ fieldKey: null, unit: "working days", direction: "AT_MOST", startValue: 15, targetValue: 8 });
    expect(targetPosition(days, reading(30, 10))).toEqual({ status: "NOT_YET", explanation: "10 working days, 2 working days above the target of at most 8 working days." });
    expect(targetPosition(days, reading(30, 7)).status).toBe("REACHED");
  });
});

describe("does the work add up?", () => {
  type Initiative = Work["initiatives"][number];
  const base = { oneOffCost: 1000, implementationMonths: 3, recurringCostPerYear: 5_000, annualBenefit: 60_000, benefitStartMonth: 4, rampMonths: 6 };
  const initiative = (over: Partial<Initiative> = {}): Initiative => ({ ref: "G-01", title: "Price uplift", countBenefit: true, benefitType: "REVENUE", base, inputs: base, ...over });
  const work = (initiatives: Initiative[], runRateEbitda: number | null = 50_000): Work => ({ initiatives, totals: runRateEbitda === null ? null : ({ runRateEbitda } as Work["totals"]) });
  const revenue = target({ fieldKey: "revenue", startValue: 5_000_000, targetValue: 5_100_000 });
  const ebitda = target({ fieldKey: "ebitda", startValue: 1_000_000, targetValue: 1_040_000 });

  it("sets revenue beside a revenue target, leaving out savings and benefits counted elsewhere", () => {
    const all = [initiative(), initiative({ ref: "G-02", countBenefit: false }), initiative({ ref: "G-03", benefitType: "COST_SAVING" })];
    expect(addsUp(revenue, work(all))).toEqual({ comparable: true, measure: "revenue a year", initiatives: 1, benefit: 60_000, needed: 100_000, gap: -40_000 });
  });
  it("sets EBITDA after running costs beside an EBITDA target", () => {
    expect(addsUp(ebitda, work([initiative()]))).toMatchObject({ comparable: true, benefit: 50_000, needed: 40_000, gap: 10_000 });
  });
  it("says why when the two can't be compared fairly", () => {
    const why = (s: CaseStatement, w: Work) => {
      const r = addsUp(s, w);
      return r.comparable ? "comparable" : r.why;
    };
    const one = work([initiative()]);
    expect(why(target(), one)).toMatch(/measures something else/);
    expect(why(target({ fieldKey: "arr" }), one)).toMatch(/measures something else/); // a revenue benefit may not recur
    expect(why({ ...revenue, startValue: null }, one)).toMatch(/no starting value/);
    expect(why({ ...revenue, targetValue: 5_000_000 }, one)).toMatch(/isn't above/);
    expect(why({ ...revenue, direction: "AT_MOST" }, one)).toMatch(/at least/);
    expect(why(revenue, work([]))).toMatch(/No growth initiative is approved/);
    expect(why(revenue, work([initiative({ base: null })]))).toMatch(/no base case/);
    expect(why(revenue, work([initiative({ benefitType: "COST_SAVING" })]))).toMatch(/brings in revenue/);
    expect(why(ebitda, work([initiative()], null))).toMatch(/gross margin/);
  });
  it("refuses a target that needs no rise", () => {
    expect(() => benefitAgainstTarget(10, 10, 5)).toThrow(RangeError);
  });
});
