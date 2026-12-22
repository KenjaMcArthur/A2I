/**
 * Six-month roadmap timing rules (FR-11). Pure functions, unit tested in tests/unit/roadmap.test.ts.
 * Days count from completion like the 100-day plan: day 0 is Day 1 and day 179 is Day 180.
 */
export const ROADMAP_LAST_DAY = 179;
export const QUICK_WIN_LAST_DAY = 99;
export const DAYS_PER_MONTH = 30;

/** Default: start on Day 1 and run for the business case's implementation months (at least one month). */
export function defaultTiming(implementationMonths: number): { startDay: number; days: number } {
  const days = Math.min(Math.max(1, implementationMonths) * DAYS_PER_MONTH, ROADMAP_LAST_DAY + 1);
  return { startDay: 0, days };
}

export function checkTiming(startDay: number, days: number) {
  if (!Number.isInteger(startDay) || !Number.isInteger(days)) throw new RangeError("Start day and length must be whole days.");
  if (startDay < 0) throw new RangeError("The roadmap starts on Day 1.");
  if (days < 1) throw new RangeError("An initiative lasts at least one day.");
  if (startDay + days - 1 > ROADMAP_LAST_DAY) throw new RangeError("The roadmap ends on Day 180: start earlier or shorten it.");
}

export type RoadmapPhase = "QUICK_WIN" | "SPANS" | "LATER";
export const PHASE_LABEL: Record<RoadmapPhase, string> = {
  QUICK_WIN: "Quick win (within the first 100 days)",
  SPANS: "Starts in the first 100 days, finishes by Day 180",
  LATER: "Days 101 to 180",
};

/** Where an initiative sits, from its first and last day. */
export function phaseOf(startDay: number, endDay: number): RoadmapPhase {
  if (endDay <= QUICK_WIN_LAST_DAY) return "QUICK_WIN";
  if (startDay > QUICK_WIN_LAST_DAY) return "LATER";
  return "SPANS";
}
