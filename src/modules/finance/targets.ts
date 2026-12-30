import { requireFinite, round } from "./calculation";

/** Compares an approved figure with the number the investment case was built on (decision D-36). */
export type TargetDirection = "AT_LEAST" | "AT_MOST";

/** `gap` is actual minus target. Whether a gap is good or bad depends on the direction, so read `met` for that. */
export function compareWithTarget(actual: number, target: number, direction: TargetDirection): { met: boolean; gap: number } {
  requireFinite("actual", actual);
  requireFinite("target", target);
  return { met: direction === "AT_LEAST" ? actual >= target : actual <= target, gap: round(actual - target, 2) };
}

/**
 * Sets a yearly benefit beside the rise a target needs. `gap` is benefit minus the rise needed, so below zero means the
 * work doesn't add up to the target. Both must already be the same kind of money.
 */
export function benefitAgainstTarget(start: number, target: number, benefit: number): { needed: number; gap: number } {
  requireFinite("start", start);
  requireFinite("target", target);
  requireFinite("benefit", benefit);
  if (target <= start) throw new RangeError("The target must be above the starting value.");
  const needed = round(target - start, 0);
  return { needed, gap: round(benefit - needed, 0) };
}

/** Full-year revenue from several initiatives. */
export function totalRevenueBenefit(benefits: number[]): number {
  benefits.forEach((b, i) => requireFinite(`benefit ${i + 1}`, b));
  return round(benefits.reduce((a, b) => a + b, 0), 0);
}
