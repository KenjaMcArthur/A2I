import { describe, expect, it } from "vitest";
import { cashAfterSpending, cashConversionPct, ebitdaGap, ebitdaIfDevelopmentExpensed, investmentSpending, netCash, operatingCash, workingCapital } from "@/modules/finance";
import { auditStatus } from "@/modules/knowledge-base/workbook";
import { formatNumber } from "@/modules/knowledge-base/values";

/** Expected values were worked out by hand from Project Brij workbook 06. */
describe("cash, debt and working capital", () => {
  it.each([
    ["FY2024", 160_000, 980_000, 705_000, 1_310_000, -875_000],
    ["FY2025", 170_000, 1_040_000, 730_000, 1_400_000, -920_000],
    ["FY2026", 205_000, 1_185_000, 760_000, 1_520_000, -890_000],
  ])("working capital %s", (_, stock, receivables, payables, deferredIncome, expected) => {
    expect(workingCapital({ stock, receivables, payables, deferredIncome }).value).toBe(expected);
  });

  it.each([
    ["FY2025", 972_400, [-60_000, -10_000, 25_000, 90_000], 310_000, 85_000, [1_017_400, 395_000, 622_400, 104.6, 64]],
    ["FY2026", 1_148_000, [-145_000, -35_000, 30_000, 120_000], 420_000, 90_000, [1_118_000, 510_000, 608_000, 97.4, 53]],
  ])("cash conversion %s", (_, ebitda, [receivables, stock, payables, deferredIncome], development, capex, expected) => {
    const operating = operatingCash(ebitda, { receivables, stock, payables, deferredIncome }).value!;
    const spending = investmentSpending(development, capex).value!;
    const left = cashAfterSpending(operating, spending).value!;
    expect([operating, spending, left, cashConversionPct(operating, ebitda).value, cashConversionPct(left, ebitda).value]).toEqual(expected);
  });

  it("net cash can be positive, zero or negative", () => {
    expect([netCash(870_400, 240_000).value, netCash(5, 5).value, netCash(100, 480).value]).toEqual([630_400, 0, -380]);
  });

  it("gives no conversion when EBITDA is zero or negative, and a negative one when spending exceeds cash", () => {
    expect(cashConversionPct(100, 0)).toMatchObject({ value: null, note: "Cash conversion needs positive EBITDA." });
    expect(cashConversionPct(100, -50).value).toBeNull();
    expect(cashConversionPct(-20, 100).value).toBe(-20);
  });

  it("compares EBITDA figures without changing them", () => {
    expect(ebitdaGap(1_394_000, 1_258_000).value).toBe(136_000);
    expect(ebitdaIfDevelopmentExpensed(1_148_000, 420_000).value).toBe(728_000);
  });

  it("refuses input that isn't a number", () => {
    expect(() => netCash(Number.NaN, 1)).toThrow();
  });

  it("shows negative money with the sign before the pound", () => {
    expect([formatNumber(-890_000, "GBP"), formatNumber(0, "GBP"), formatNumber(-0.2, "GBP")]).toEqual(["-£890,000", "£0", "£0"]);
  });
});

describe("whether a year is audited", () => {
  const brij = "Management accounts, unaudited for FY2026. Statutory audits are complete for earlier years";
  it.each([
    ["FY2026", brij, "MANAGEMENT"],
    ["FY2025", brij, "AUDITED"],
    ["FY2027", brij, "UNKNOWN"],
    [null, brij, "UNKNOWN"],
    ["FY2026", "GBP. FY2026 is unaudited. Liabilities are shown in brackets.", "MANAGEMENT"],
    ["FY2025", "GBP. FY2026 is unaudited. Liabilities are shown in brackets.", "UNKNOWN"],
    ["FY2025", "Management accounts, unaudited", "MANAGEMENT"],
    ["FY2025", "Audited statutory accounts", "AUDITED"],
    ["FY2025", "These figures have not been audited", "MANAGEMENT"],
    ["FY2025", "Audit pending", "MANAGEMENT"],
    ["FY2025", "", "MANAGEMENT"],
  ])("%s, %s: %s", (period, basis, expected) => {
    expect(auditStatus(period, basis)).toBe(expected);
  });
});
