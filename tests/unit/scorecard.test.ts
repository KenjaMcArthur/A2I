import { describe, expect, it } from "vitest";
import { factMatches, matchFacts, matchSet, passes, pct, renderReport, textMatches } from "@/modules/evaluation/scorecard";

const fact = (fieldKey: string, valueText: string, valueNumber: number | null = null, period: string | null = null) => ({ fieldKey, valueText, valueNumber, period });

describe("results scorecard rules (milestone 8)", () => {
  it("matches numbers within 0.05 and needs the same field and period", () => {
    expect(factMatches({ field: "revenue", value: 5_200_000, period: "FY2025" }, fact("revenue", "£5.2m", 5_200_000, "FY2025"))).toBe(true);
    expect(factMatches({ field: "revenue", value: 5_200_000, period: "FY2025" }, fact("revenue", "£5.2m", 5_200_000, "FY2024"))).toBe(false);
    expect(factMatches({ field: "revenue_growth_pct", value: 11.1 }, fact("revenue_growth_pct", "11%", 11))).toBe(false);
    expect(factMatches({ field: "ebitda", value: 936_000 }, fact("revenue", "", 936_000))).toBe(false);
  });

  it("matches faithful rewordings of free text, not different facts", () => {
    expect(textMatches("AtlasPay, AtlasHR, Atlas Managed Payroll", "AtlasPay, AtlasHR and Atlas Managed Payroll")).toBe(true);
    expect(textMatches("Founders 70%, private angel investors 30%", "Two founders (70%) and private angel investors (30%)")).toBe(true);
    expect(textMatches("Founders 70%, private angel investors 30%", "Founders 65%, Calderstone Seed Fund LP 25%, employees 10%")).toBe(false);
    expect(textMatches("Leeds, United Kingdom", "Manchester, United Kingdom")).toBe(false);
  });

  it("uses each extracted fact once and lists what was missed", () => {
    const r = matchFacts(
      [{ field: "employee_count", value: 62 }, { field: "employee_count", value: 58 }],
      [fact("employee_count", "62", 62), fact("customer_count", "480", 480)],
    );
    expect(r).toMatchObject({ expected: 2, found: 1, missed: [{ value: 58 }] });
    expect(r.extra.map((x) => x.fieldKey)).toEqual(["customer_count"]);
    expect(matchSet(["a", "b", "c"], ["c", "a", "z"])).toEqual({ expected: 3, found: 2, missed: ["b"] });
  });

  it("judges targets and writes a report that leads with what isn't measured", () => {
    expect(pct(39, 42)).toBe(92.9);
    expect(passes({ name: "x", target: "95%", found: 39, of: 42, rule: { atLeast: 0.95 } })).toBe(false);
    expect(passes({ name: "x", target: "None", found: 0, of: 30, rule: { none: true } })).toBe(true);
    const md = renderReport([{ name: "Case", documents: 2, notes: [], measures: [{ name: "Facts", target: "95%", found: 19, of: 20, rule: { atLeast: 0.95 } }] }], { date: "2026-12-23", command: "pnpm eval:scorecard" });
    expect(md).toContain("Live AI accuracy is **Not measured**");
    expect(md).toContain("| Facts | 95% | 19 of 20 (95%) | Verified: meets target |");
  });
});
