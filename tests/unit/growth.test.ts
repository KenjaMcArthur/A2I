import { describe, expect, it } from "vitest";
import { findOverlaps, priorityScore, rankInitiatives } from "@/modules/growth/scoring";

const s = (valueScore: number, effortScore: number, speedScore = 3, riskScore = 3, alignmentScore = 3) => ({ valueScore, effortScore, speedScore, riskScore, alignmentScore });

describe("prioritisation", () => {
  it("scores 2 × value + speed + alignment + (6 - effort) + (6 - risk)", () => {
    expect(priorityScore(s(5, 1, 5, 1, 5))).toBe(30);
    expect(priorityScore(s(1, 5, 1, 5, 1))).toBe(6);
    expect(priorityScore(s(4, 2))).toBe(8 + 3 + 3 + 4 + 3);
    expect(() => priorityScore(s(0, 1))).toThrow(RangeError);
  });

  it("orders by score, and places a pinned item at its rank", () => {
    const items = [
      { ref: "G-01", rankOverride: null, ...s(2, 3) },
      { ref: "G-02", rankOverride: null, ...s(5, 1) },
      { ref: "G-03", rankOverride: null, ...s(3, 3) },
    ];
    expect(rankInitiatives(items).map((i) => i.ref)).toEqual(["G-02", "G-03", "G-01"]);
    items[0].rankOverride = 1 as never;
    expect(rankInitiatives(items).map((i) => [i.ref, i.rank])).toEqual([["G-01", 1], ["G-02", 2], ["G-03", 3]]);
  });
});

describe("overlap checks", () => {
  const o = (ref: string, benefitType: string, benefitTarget: string, countBenefit = true, overlapNote: string | null = null) => ({ id: ref, ref, title: ref, benefitType, benefitTarget, countBenefit, overlapNote });
  it("groups the same benefit type from the same target, ignoring case and spaces", () => {
    const groups = findOverlaps([o("G-01", "REVENUE", "Legacy customers"), o("G-02", "REVENUE", " legacy  Customers"), o("G-03", "COST_SAVING", "Legacy customers")]);
    expect(groups.map((g) => g.items.map((i) => i.ref))).toEqual([["G-01", "G-02"]]);
    expect(groups[0].resolved).toBe(false);
  });
  it("is resolved when all but one benefit is left out, or every item explains why it is separate", () => {
    expect(findOverlaps([o("G-01", "REVENUE", "X"), o("G-02", "REVENUE", "X", false, "Counted in G-01")])[0].resolved).toBe(true);
    expect(findOverlaps([o("G-01", "REVENUE", "X", true, "Price"), o("G-02", "REVENUE", "X", true, "Volume")])[0].resolved).toBe(true);
  });
});
