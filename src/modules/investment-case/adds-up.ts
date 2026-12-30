import { benefitAgainstTarget, totalRevenueBenefit } from "@/modules/finance";
import type { envelopeContent } from "@/modules/growth/economics";
import type { CaseStatement } from "./drift";

/**
 * "Does the work add up?" (D-36 part 2): the approved growth initiatives' base-case benefit beside the rise a target needs.
 * All sums come from src/modules/finance. The benefit is a full year once everything runs, in EBITDA or in revenue, so
 * only targets in those two can be compared fairly. Every other target says why it can't.
 */
const EBITDA_FIELDS = ["ebitda", "ebitda_sellers_adjusted", "ebitda_supported_adjusted"];

export type Work = Pick<Awaited<ReturnType<typeof envelopeContent>>, "initiatives" | "totals">;
export type AddsUp = { comparable: true; measure: string; needed: number; benefit: number; gap: number; initiatives: number } | { comparable: false; why: string };

export function addsUp(s: CaseStatement, work: Work): AddsUp {
  const no = (why: string): AddsUp => ({ comparable: false, why });
  const ebitda = s.fieldKey !== null && EBITDA_FIELDS.includes(s.fieldKey);
  if (!ebitda && s.fieldKey !== "revenue") return no("Initiatives are valued in pounds of revenue or EBITDA a year, and this target measures something else.");
  if (s.direction !== "AT_LEAST" || s.targetValue === null) return no("Only a target to reach at least a number can be compared with a benefit.");
  if (s.startValue === null) return no("The target has no starting value, so the rise it needs isn't known.");
  if (s.targetValue <= s.startValue) return no("The target isn't above its starting value, so it needs no rise.");
  if (work.initiatives.length === 0) return no("No growth initiative is approved yet.");
  if (work.initiatives.some((i) => i.base === null)) return no("An approved initiative has no base case.");

  // An initiative whose benefit is counted in another one adds nothing here, as in the investment envelope.
  const counted = work.initiatives.filter((i) => i.countBenefit);
  if (ebitda) {
    if (!work.totals) return no("A revenue initiative can't be turned into EBITDA until a gross margin is approved.");
    return result(s.startValue, s.targetValue, work.totals.runRateEbitda, "EBITDA a year, after running costs", counted.length);
  }
  const revenue = counted.filter((i) => i.benefitType === "REVENUE");
  if (revenue.length === 0) return no("No approved initiative brings in revenue.");
  return result(s.startValue, s.targetValue, totalRevenueBenefit(revenue.map((i) => i.base!.annualBenefit)), "revenue a year", revenue.length);
}

function result(start: number, target: number, benefit: number, measure: string, initiatives: number): AddsUp {
  return { comparable: true, measure, benefit, initiatives, ...benefitAgainstTarget(start, target, benefit) };
}
