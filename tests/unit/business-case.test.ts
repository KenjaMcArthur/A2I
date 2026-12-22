import { describe, expect, it } from "vitest";
import { cashProfile, investmentEnvelope, paybackMonth, rampFraction, revenueToEbitda, roi3Year, runRateEbitda, sensitivity, sixMonthBenefit, type CaseInputs } from "@/modules/finance";

// Worked by hand (milestone 5 plan): £60k spent over 3 months; from month 4, £120k a year of benefit reached over
// 3 months (£3,333, £6,667, then £10,000 a month) and £12k a year (£1,000 a month) of recurring cost.
const caseA: CaseInputs = { oneOffCost: 60_000, implementationMonths: 3, recurringCostPerYear: 12_000, annualBenefit: 120_000, benefitStartMonth: 4, rampMonths: 3 };

describe("business case arithmetic (hand-worked example)", () => {
  it("ramps the benefit in equal steps", () => {
    expect([3, 4, 5, 6, 7].map((m) => rampFraction(m, 4, 3))).toEqual([0, 1 / 3, 2 / 3, 1, 1]);
    expect(rampFraction(4, 4, 0)).toBe(1);
  });

  it("builds the monthly cash profile", () => {
    const rows = cashProfile(caseA);
    expect(rows).toHaveLength(36);
    expect(rows.slice(0, 6).map((r) => r.cumulative)).toEqual([-20_000, -40_000, -60_000, -57_667, -52_000, -43_000]);
    expect(rows[3]).toMatchObject({ cost: 1_000, benefit: 3_333 });
  });

  it("pays back in month 11 (cumulative -7,000 in month 10, +2,000 in month 11)", () => {
    expect(paybackMonth(caseA).value).toBe(11);
  });

  it("3-year ROI: (320,000 - 93,000) / 93,000 = 244.1%", () => {
    expect(roi3Year(caseA)).toMatchObject({ value: 244.1, inputs: { totalBenefit: 320_000, totalCost: 93_000 } });
  });

  it("six-month benefit is £20,000 against a £120,000 run-rate; run-rate EBITDA £108,000", () => {
    expect(sixMonthBenefit(caseA).value).toBe(20_000);
    expect(runRateEbitda(caseA).value).toBe(108_000);
  });

  it("sensitivity: 20% less benefit pays back in month 13", () => {
    const s = sensitivity(caseA);
    expect(s.benefitDown.payback.value).toBe(13);
    expect(s.costUp.roi.value).toBeLessThan(roi3Year(caseA).value!);
  });

  it("handles no cost, never paying back, and bad inputs", () => {
    expect(paybackMonth({ ...caseA, oneOffCost: 0, recurringCostPerYear: 0 }).value).toBe(0);
    expect(roi3Year({ ...caseA, oneOffCost: 0, recurringCostPerYear: 0 }).value).toBeNull();
    expect(paybackMonth({ ...caseA, annualBenefit: 1_000 })).toMatchObject({ value: null, note: "Not paid back within 36 months." });
    expect(() => cashProfile({ ...caseA, oneOffCost: -1 })).toThrow(RangeError);
    expect(() => cashProfile({ ...caseA, benefitStartMonth: 0 })).toThrow(RangeError);
    expect(() => cashProfile({ ...caseA, implementationMonths: 1.5 })).toThrow(RangeError);
  });

  it("converts a revenue benefit to EBITDA with the gross margin", () => {
    expect(revenueToEbitda(100_000, 72.5).value).toBe(72_500);
    expect(() => revenueToEbitda(100_000, 120)).toThrow(RangeError);
  });
});

describe("investment envelope", () => {
  it("adds plan and growth one-off costs, contingency, recurring costs and benefits", () => {
    expect(investmentEnvelope({ planCosts: [10_000, 5_000], initiatives: [caseA], contingencyPct: 10 })).toMatchObject({
      planOneOff: 15_000, growthOneOff: 60_000, contingency: 7_500, totalInvestment: 82_500,
      recurringCostPerYear: 12_000, annualBenefit: 120_000, sixMonthBenefit: 20_000, runRateEbitda: 108_000,
    });
  });
  it("rejects contingency outside 0 to 100%", () => {
    expect(() => investmentEnvelope({ planCosts: [], initiatives: [], contingencyPct: 150 })).toThrow(RangeError);
  });
});

describe("Atlas growth workshop answer key (worked by hand)", async () => {
  const key = (await import("../../test-data/project-atlas/expected-results/08-growth-workshop-notes.json")).default;
  const { paybackMonth: pb, roi3Year: roi, sixMonthBenefit: six, runRateEbitda: rr, revenueToEbitda: r2e } = await import("@/modules/finance");
  it("reporting automation: payback month 27, ROI 28.2%, £6,000 in six months", () => {
    const c = key.opportunities[3].cases.BASE;
    const expected = key.opportunities[3].baseResults!;
    expect([pb(c).value, roi(c).value, six(c).value, rr(c).value]).toEqual([expected.paybackMonth, expected.roi3YearPct, expected.sixMonthBenefit, expected.runRateEbitda]);
  });
  it("HR cross-sell at a 73% margin: £55,188 a year of EBITDA, payback month 16", () => {
    const o = key.opportunities[0];
    const ebitda = r2e(o.cases.BASE.annualBenefit, key.grossMarginPct).value!;
    expect(ebitda).toBe(o.baseResults!.annualEbitdaBenefit);
    const c = { ...o.cases.BASE, annualBenefit: ebitda };
    expect([pb(c).value, six(c).value]).toEqual([o.baseResults!.paybackMonth, o.baseResults!.sixMonthBenefit]);
  });
});
