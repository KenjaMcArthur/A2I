import { describe, expect, it } from "vitest";
import {
  grossRevenueRetention,
  growthPct,
  logoChurn,
  marginPct,
  netRevenueRetention,
  round,
  scheduleTotals,
  sharePct,
  topCustomerConcentration,
  total,
  type CustomerRow,
} from "@/modules/finance";

describe("rounding", () => {
  it("rounds half away from zero without floating-point errors", () => {
    expect(round(1.005, 2)).toBe(1.01);
    expect(round(2.45)).toBe(2.5);
    expect(round(-2.45)).toBe(-2.5);
    expect(round(11.111111)).toBe(11.1);
  });
});

describe("Atlas headline figures (worked by hand from the IM)", () => {
  it("revenue growth FY2025: (5.2m - 4.68m) / 4.68m = 11.1%", () => {
    expect(growthPct(5_200_000, 4_680_000)).toMatchObject({ value: 11.1, unit: "%", inputs: { current: 5_200_000, prior: 4_680_000 } });
  });

  it("EBITDA margin FY2025: 936k / 5.2m = 18.0%", () => {
    expect(marginPct(936_000, 5_200_000).value).toBe(18);
  });

  it("recurring revenue share: 3.952m / 5.2m = 76.0%", () => {
    expect(sharePct(3_952_000, 5_200_000, "Recurring revenue").value).toBe(76);
  });

  it("adds revenue lines", () => {
    expect(total([3_952_000, 780_000, 468_000], "Revenue").value).toBe(5_200_000);
  });
});

describe("edge cases return no value with a reason instead of a wrong number", () => {
  it("growth from zero", () => {
    const g = growthPct(100, 0);
    expect(g.value).toBeNull();
    expect(g.note).toMatch(/zero/);
  });
  it("margin on zero revenue, share of zero total or negative part", () => {
    expect(marginPct(10, 0).value).toBeNull();
    expect(sharePct(1, 0, "x").value).toBeNull();
    expect(sharePct(-1, 10, "x").value).toBeNull();
  });
  it("negative margins and declines are calculated, not hidden", () => {
    expect(marginPct(-50, 1000).value).toBe(-5);
    expect(growthPct(90, 100).value).toBe(-10);
  });
  it("refuses non-numbers", () => {
    expect(() => growthPct(Number.NaN, 1)).toThrow(RangeError);
  });
});

describe("retention from a customer schedule", () => {
  // Five customers, worked by hand:
  // A kept flat 100 -> 100; B upsold 100 -> 150; C downsold 100 -> 60; D churned 100 -> 0; E is new 0 -> 50.
  const rows: CustomerRow[] = [
    { customerId: "A", arrStart: 100, arrEnd: 100 },
    { customerId: "B", arrStart: 100, arrEnd: 150 },
    { customerId: "C", arrStart: 100, arrEnd: 60 },
    { customerId: "D", arrStart: 100, arrEnd: 0 },
    { customerId: "E", arrStart: 0, arrEnd: 50 },
  ];

  it("GRR ignores upsell and new customers: (100 + 100 + 60 + 0) / 400 = 65%", () => {
    expect(grossRevenueRetention(rows)).toMatchObject({ value: 65, inputs: { startArr: 400, retainedArr: 260, customers: 4 } });
  });

  it("NRR includes upsell but not new customers: (100 + 150 + 60 + 0) / 400 = 77.5%", () => {
    expect(netRevenueRetention(rows).value).toBe(77.5);
  });

  it("logo churn: 1 of 4 starting customers lost = 25%", () => {
    expect(logoChurn(rows).value).toBe(25);
  });

  it("top 2 concentration of end ARR: (150 + 100) / 360 = 69.4%", () => {
    expect(topCustomerConcentration(rows, 2).value).toBe(69.4);
  });

  it("totals", () => {
    expect(scheduleTotals(rows)).toEqual({ arrStart: 400, arrEnd: 360, customersAtStart: 4, customersAtEnd: 4, newCustomers: 1 });
  });

  it("rejects duplicates and negative ARR", () => {
    expect(() => grossRevenueRetention([...rows, rows[0]])).toThrow(/twice/);
    expect(() => netRevenueRetention([{ customerId: "X", arrStart: -1, arrEnd: 0 }])).toThrow(/negative/);
  });

  it("an empty schedule gives no value rather than 0% or 100%", () => {
    expect(grossRevenueRetention([]).value).toBeNull();
    expect(topCustomerConcentration([]).value).toBeNull();
  });
});
