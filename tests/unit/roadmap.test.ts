import { describe, expect, it } from "vitest";
import { costByGroup } from "@/modules/finance";
import { checkTiming, defaultTiming, phaseOf } from "@/modules/growth/timing";

describe("six-month roadmap timing", () => {
  it("defaults to Day 1 for the implementation months, within 180 days", () => {
    expect(defaultTiming(1)).toEqual({ startDay: 0, days: 30 });
    expect(defaultTiming(3)).toEqual({ startDay: 0, days: 90 });
    expect(defaultTiming(0)).toEqual({ startDay: 0, days: 30 });
    expect(defaultTiming(12)).toEqual({ startDay: 0, days: 180 });
  });

  it("keeps initiatives inside Days 1 to 180", () => {
    expect(() => checkTiming(0, 180)).not.toThrow();
    expect(() => checkTiming(-1, 10)).toThrow(/Day 1/);
    expect(() => checkTiming(0, 0)).toThrow(/at least one day/);
    expect(() => checkTiming(170, 11)).toThrow(/Day 180/);
    expect(() => checkTiming(1.5, 10)).toThrow(/whole days/);
  });

  it("names the phase from the first and last day", () => {
    expect(phaseOf(0, 99)).toBe("QUICK_WIN");
    expect(phaseOf(50, 100)).toBe("SPANS");
    expect(phaseOf(100, 179)).toBe("LATER");
  });
});

describe("costByGroup", () => {
  it("adds costs per group, largest first", () => {
    expect(costByGroup([{ group: "WS02", cost: 2000 }, { group: "WS07", cost: 5000 }, { group: "WS02", cost: 8000 }, { group: "WS11", cost: 0 }])).toEqual([
      { group: "WS02", total: 10000, count: 2 },
      { group: "WS07", total: 5000, count: 1 },
      { group: "WS11", total: 0, count: 1 },
    ]);
    expect(() => costByGroup([{ group: "WS02", cost: -1 }])).toThrow(/negative/);
  });
});
