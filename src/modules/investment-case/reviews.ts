import { compareWithTarget } from "@/modules/finance";
import { dayToDate } from "@/modules/planning/dependencies";
import { DIRECTION_LABELS, showGap, showNumber, unitOf, type CaseStatement } from "./drift";

/**
 * Reviews after Day 1 (decision D-36 part 2): is each target being reached? Pure rules: no AI and no database, tested in
 * tests/unit/case-reviews.test.ts. A person enters the figure and its source; code works out the gap. Six months is the last review.
 */
export const REVIEW_DAYS = [30, 60, 100, 180];
export const reviewLabel = (day: number) => (day === 180 ? "Six-month" : `Day ${day}`);

/** Reviews whose day has come. Day 1 is the completion date itself, so "Day 30" is 29 days after it. */
export function dueReviews(completion: Date | null, completed: boolean, today: Date): { day: number; due: Date }[] {
  if (!completion || !completed) return [];
  return REVIEW_DAYS.map((day) => ({ day, due: dayToDate(completion, day - 1) })).filter((r) => r.due <= today);
}

/** An objective code can follow: it has a number to reach. */
export const hasTarget = (s: CaseStatement) => s.kind === "OBJECTIVE" && s.targetValue !== null && s.direction !== null;

/** What a target's number measures. A figure entered for one measure is never compared with another. */
export const measureOf = (s: Pick<CaseStatement, "fieldKey" | "unit">) => s.fieldKey ?? s.unit ?? "";

export type Reading = { thesisItemId: string; measure: string; day: number; value: number; asOf: Date; recordedAt: Date };

/** One figure for each review, latest review first. A correction replaces the earlier figure for the same review. */
export function countedReadings<T extends Reading>(s: CaseStatement, readings: T[]): T[] {
  const mine = readings.filter((r) => r.thesisItemId === s.thesisItemId && r.measure === measureOf(s));
  mine.sort((a, b) => b.day - a.day || b.recordedAt.getTime() - a.recordedAt.getTime());
  return mine.filter((r, i) => i === 0 || mine[i - 1].day !== r.day);
}

export type TargetStatus = "NO_FIGURE" | "REACHED" | "NOT_YET" | "MISSED";
export const TARGET_STATUS_LABELS: Record<TargetStatus, string> = { NO_FIGURE: "No figure yet", REACHED: "Target reached", NOT_YET: "Not there yet", MISSED: "Target missed" };

/** Where a target stands on its latest figure. "Missed" needs a figure from the target date or later. */
export function targetPosition(s: CaseStatement, latest: Pick<Reading, "value" | "asOf"> | null): { status: TargetStatus; explanation: string } {
  if (!latest) return { status: "NO_FIGURE", explanation: "" };
  const unit = unitOf(s);
  const { met, gap } = compareWithTarget(latest.value, s.targetValue!, s.direction!);
  const target = `the target of ${DIRECTION_LABELS[s.direction!].toLowerCase()} ${showNumber(s.targetValue!, unit)}`;
  const difference = gap === 0 ? `exactly ${target}` : `${showGap(gap, unit)} ${gap < 0 ? "below" : "above"} ${target}`;
  const status = met ? "REACHED" : s.dueOn && latest.asOf >= s.dueOn ? "MISSED" : "NOT_YET";
  return { status, explanation: `${showNumber(latest.value, unit)}, ${difference}.` };
}
