import { describe, expect, it } from "vitest";
import { adjustedEbitda, netCashAfterDebtLike } from "@/modules/finance";
import { amountsIn, amountsQuoted } from "@/modules/knowledge-base/adjustments";

describe("adjusted EBITDA and net cash after debt-like items (Project Brij, worked out by hand)", () => {
  const lines = (...a: number[]) => a.map((amount, i) => ({ title: `Item ${i + 1}`, amount }));
  it("adds adjustments to reported EBITDA", () => {
    expect(adjustedEbitda(1_148_000, lines(50_000, 60_000, 0)).value).toBe(1_258_000);
    expect(adjustedEbitda(1_148_000, lines(96_000, 60_000, 90_000)).value).toBe(1_394_000);
    expect(adjustedEbitda(1_148_000, lines(-420_000)).value).toBe(728_000);
    expect(adjustedEbitda(-10_000, []).value).toBe(-10_000);
  });
  it("takes debt-like items off net cash, which can go negative", () => {
    expect(netCashAfterDebtLike(630_400, lines(112_000, 45_000, 38_000)).value).toBe(435_400);
    expect(netCashAfterDebtLike(100, lines(300)).value).toBe(-200);
  });
  it("keeps both lines when two items share a name", () => {
    const c = adjustedEbitda(100, [{ title: "Legal", amount: 1 }, { title: "Legal", amount: 2 }]);
    expect(c).toMatchObject({ value: 103, inputs: { "Reported EBITDA": 100, Legal: 1, "Legal (2)": 2 } });
  });
  it("refuses input that isn't a number", () => {
    expect(() => adjustedEbitda(100, lines(Number.NaN))).toThrow();
  });
});

describe("amounts must be written in the quote", () => {
  it("reads the ways documents write money", () => {
    expect(amountsIn("tax of £112,000, repairs of £1.258 million and £50k, or (£7.50)")).toEqual([112_000, 1_258_000, 50_000, 7.5]);
  });
  it("accepts a zero as a judgement, and a negative amount by its size", () => {
    expect(amountsQuoted([90_000, 0], ["costs of £90,000"])).toBe(true);
    expect(amountsQuoted([null, -90_000], ["costs of £90,000"])).toBe(true);
  });
  it("refuses an amount that isn't there, or is only part of a longer number", () => {
    expect(amountsQuoted([9_000], ["costs of £90,000"])).toBe(false);
    expect(amountsQuoted([60_000], ["£160,000"])).toBe(false);
  });
});
