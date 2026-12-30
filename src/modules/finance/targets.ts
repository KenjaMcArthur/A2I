import { requireFinite, round } from "./calculation";

/** Compares an approved figure with the number the investment case was built on (decision D-36). */
export type TargetDirection = "AT_LEAST" | "AT_MOST";

/** `gap` is actual minus target. Whether a gap is good or bad depends on the direction, so read `met` for that. */
export function compareWithTarget(actual: number, target: number, direction: TargetDirection): { met: boolean; gap: number } {
  requireFinite("actual", actual);
  requireFinite("target", target);
  return { met: direction === "AT_LEAST" ? actual >= target : actual <= target, gap: round(actual - target, 2) };
}
