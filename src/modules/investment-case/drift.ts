import { createHash } from "node:crypto";
import type { CaseCheckStatus, CaseDirection, DealStage, DriftChoice, ThesisKind } from "@/generated/prisma/enums";
import { compareWithTarget } from "@/modules/finance";
import { formatNumber } from "@/modules/knowledge-base/values";
import { getField, PROFILE_FIELDS } from "@/modules/profile-fields/catalogue";

/**
 * Where a deal moves away from the case it was approved on (decision D-36). Pure rules: no AI and no database, tested
 * in tests/unit/investment-case.test.ts. Code compares numbers and records; a person judges everything else.
 */
export type CaseStatement = {
  thesisItemId: string;
  kind: ThesisKind;
  title: string;
  detail: string;
  successMeasure: string | null;
  reworded: boolean;
  fieldKey: string | null;
  unit: string | null;
  direction: CaseDirection | null;
  startValue: number | null;
  targetValue: number | null;
  dueOn: Date | null;
};

export type CaseStatus = CaseCheckStatus | "NOT_CHECKED";
export const CASE_STATUS_LABELS: Record<CaseStatus, string> = { HOLDING: "Holding", IN_DOUBT: "In doubt", BROKEN: "Broken", NOT_CHECKED: "Not checked" };
export const DIRECTION_LABELS: Record<CaseDirection, string> = { AT_LEAST: "At least", AT_MOST: "At most" };
export const CHOICE_LABELS: Record<DriftChoice, string> = { BACK_ON_PLAN: "Get back on plan", CHANGE_CASE: "Change the case", ACCEPT: "Accept it" };

/** Profile fields code can compare: those holding a number. */
export const COMPARABLE_FIELDS = PROFILE_FIELDS.filter((f) => f.type === "money" || f.type === "percent" || f.type === "integer");
const FIELD_UNITS: Record<string, string | null> = { money: "GBP", percent: "%" };

/** The unit a statement's numbers are in: the profile field's own, or the words a person typed. */
export function unitOf(s: Pick<CaseStatement, "fieldKey" | "unit">): string | null {
  const field = s.fieldKey ? getField(s.fieldKey) : undefined;
  return field ? (FIELD_UNITS[field.type] ?? null) : s.unit;
}

/** "£1,394,000", "104%" or "8 working days". */
export function showNumber(value: number, unit: string | null): string {
  const n = formatNumber(value, unit)!;
  return unit && unit !== "GBP" && unit !== "%" ? `${n} ${unit}` : n;
}

/** A difference between two percentages is in percentage points. */
export function showGap(gap: number, unit: string | null): string {
  const size = Math.abs(gap);
  return showNumber(size, unit).replace("%", size === 1 ? " percentage point" : " percentage points");
}

/** Changes whenever the locked wording or numbers do. The owner isn't part of it. */
export function statementKey(s: CaseStatement): string {
  const parts = [s.title, s.detail, s.successMeasure, s.fieldKey, s.unit, s.direction, s.startValue, s.targetValue, s.dueOn?.toISOString().slice(0, 10) ?? null];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);
}

/** One fingerprint for the whole draft, so nobody locks something other than what they were shown. */
export function caseHash(statements: CaseStatement[]): string {
  return createHash("sha256").update(JSON.stringify(statements.map((s) => [s.thesisItemId, statementKey(s)]).sort())).digest("hex");
}

/** What locking now would change. */
export function caseChanges(locked: CaseStatement[], draft: CaseStatement[]) {
  const before = new Map(locked.map((s) => [s.thesisItemId, s]));
  const after = new Set(draft.map((s) => s.thesisItemId));
  return {
    added: draft.filter((s) => !before.has(s.thesisItemId)),
    changed: draft.filter((s) => before.has(s.thesisItemId) && statementKey(before.get(s.thesisItemId)!) !== statementKey(s)),
    removed: locked.filter((s) => !after.has(s.thesisItemId)),
  };
}

const INVESTMENT_APPROVED: DealStage[] = ["INVESTMENT_APPROVAL", "SPA_SIGNED", "COMPLETED", "POST_CLOSE", "PLAN_APPROVED"];
/** The case is locked when investment is approved. A later stage counts too, for deals that skipped recording it. */
export function investmentApproved(current: DealStage, recorded: DealStage[]): boolean {
  return [current, ...recorded].some((s) => INVESTMENT_APPROVED.includes(s));
}

export type ApprovedFigure = { fieldKey: string; value: number; period: string | null; approvedOrder: number };

const yearOf = (period: string | null) => Number(period?.match(/\d{4}(?!.*\d{4})/)?.[0] ?? 0);

/** The approved figure for the latest year. Within one year, the one recorded last. */
export function latestFigure(figures: ApprovedFigure[], fieldKey: string): ApprovedFigure | null {
  const mine = figures.filter((f) => f.fieldKey === fieldKey);
  return mine.sort((a, b) => yearOf(b.period) - yearOf(a.period) || b.approvedOrder - a.approvedOrder)[0] ?? null;
}

/** True when code, not a person, decides whether this assumption holds. */
export function comparedByCode(s: CaseStatement): boolean {
  return s.fieldKey !== null && s.targetValue !== null && s.direction !== null;
}

export type Judgement = { id: string; statementKey: string; status: CaseCheckStatus; evidenceStands: boolean };
export type AssumptionState = { status: CaseStatus; byCode: boolean; explanation: string; basis: string };

/** `judgement` is the newest check a person made on this assumption, if any. */
export function assumptionState(s: CaseStatement, figures: ApprovedFigure[], judgement: Judgement | null): AssumptionState {
  if (comparedByCode(s)) {
    const label = getField(s.fieldKey!)!.label;
    const actual = latestFigure(figures, s.fieldKey!);
    if (!actual) return { status: "NOT_CHECKED", byCode: true, explanation: `No approved figure for ${label} yet.`, basis: "none" };
    const { met, gap } = compareWithTarget(actual.value, s.targetValue!, s.direction!);
    const unit = unitOf(s);
    const difference = gap === 0 ? "exactly as assumed" : `${showGap(gap, unit)} ${gap < 0 ? "below" : "above"} the assumption`;
    return {
      status: met ? "HOLDING" : "BROKEN",
      byCode: true,
      explanation: `${label}${actual.period ? `, ${actual.period}` : ""}: ${showNumber(actual.value, unit)}, ${difference}.`,
      basis: `${actual.value}@${actual.period ?? ""}`,
    };
  }
  if (!judgement) return { status: "NOT_CHECKED", byCode: false, explanation: "Nobody has checked this yet.", basis: "none" };
  if (judgement.statementKey !== statementKey(s)) return { status: "NOT_CHECKED", byCode: false, explanation: "The case has changed since this was last checked.", basis: "none" };
  if (!judgement.evidenceStands) return { status: "NOT_CHECKED", byCode: false, explanation: "The evidence behind the last check is no longer approved, so it needs checking again.", basis: "none" };
  return { status: judgement.status, byCode: false, explanation: "", basis: judgement.id };
}

const COMMON = new Set(["within", "least", "most", "from", "with", "that", "this", "their", "they", "have", "must", "each", "than", "into", "group", "days", "months"]);
function subjectWords(text: string, unit: string): Set<string> {
  const skip = new Set(unit.toLowerCase().split(/\s+/));
  return new Set((text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !COMMON.has(w) && !skip.has(w)));
}

export type MandateText = { id: string; text: string };

/**
 * An approved mandate item that asks for less than the target. It must state a number in the same unit and share at least
 * two subject words, so "within 100 days" of security work is never set against monthly accounts.
 */
export function mandateClash(s: CaseStatement, mandate: MandateText[]): { item: MandateText; value: number } | null {
  const unit = unitOf(s);
  if (s.targetValue === null || !s.direction || !unit || unit === "GBP") return null;
  const pattern = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${unit.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}`, "gi");
  const about = subjectWords(`${s.title} ${s.detail} ${s.successMeasure ?? ""}`, unit);
  for (const item of mandate) {
    if ([...subjectWords(item.text, unit)].filter((w) => about.has(w)).length < 2) continue;
    for (const m of item.text.matchAll(pattern)) {
      if (!compareWithTarget(Number(m[1]), s.targetValue, s.direction).met) return { item, value: Number(m[1]) };
    }
  }
  return null;
}

export type DriftKind = "BROKEN_ASSUMPTION" | "NO_ACTIVITY" | "MANDATE_CLASH" | "UNLINKED_WORK";
export const DRIFT_LABELS: Record<DriftKind, string> = {
  BROKEN_ASSUMPTION: "Broken assumption",
  NO_ACTIVITY: "Objective with no activity",
  MANDATE_CLASH: "Mandate asks for less",
  UNLINKED_WORK: "Work with no link to the deal",
};
/** Changing the case only answers a drift about the case itself. */
export const CHOICES_FOR: Record<DriftKind, DriftChoice[]> = {
  BROKEN_ASSUMPTION: ["BACK_ON_PLAN", "CHANGE_CASE", "ACCEPT"],
  MANDATE_CLASH: ["BACK_ON_PLAN", "CHANGE_CASE", "ACCEPT"],
  NO_ACTIVITY: ["BACK_ON_PLAN", "ACCEPT"],
  UNLINKED_WORK: ["BACK_ON_PLAN", "ACCEPT"],
};

/** `activityId` is set for a plan activity that a person can link to what it serves. */
export type Drift = { key: string; kind: DriftKind; title: string; detail: string; serious: boolean; activityId?: string };

export type WorkItem = { id: string; ref: string; title: string; type: "activity" | "initiative"; linked: boolean };

export function findDrift(input: {
  assumptions: { statement: CaseStatement; state: AssumptionState }[];
  objectives: CaseStatement[];
  /** Thesis items that a plan activity or an approved growth initiative serves. */
  servedIds: Set<string>;
  /** Before there is a plan, every objective would look forgotten. */
  planExists: boolean;
  mandate: MandateText[];
  work: WorkItem[];
}): Drift[] {
  const drifts: Drift[] = [];
  for (const { statement: s, state } of input.assumptions) {
    if (state.status !== "BROKEN") continue;
    drifts.push({ key: `BROKEN|${s.thesisItemId}|${statementKey(s)}|${state.basis}`, kind: "BROKEN_ASSUMPTION", title: s.title, detail: state.explanation, serious: true });
  }
  for (const s of input.objectives) {
    if (input.planExists && !input.servedIds.has(s.thesisItemId)) {
      drifts.push({ key: `NO_ACTIVITY|${s.thesisItemId}|${statementKey(s)}`, kind: "NO_ACTIVITY", title: s.title, detail: "Nothing in the 100-day plan or the approved growth initiatives serves this objective.", serious: true });
    }
  }
  for (const s of [...input.objectives, ...input.assumptions.map((a) => a.statement)]) {
    const clash = mandateClash(s, input.mandate);
    if (!clash) continue;
    const unit = unitOf(s);
    drifts.push({
      key: `MANDATE|${s.thesisItemId}|${statementKey(s)}|${clash.item.id}|${clash.value}`,
      kind: "MANDATE_CLASH",
      title: s.title,
      detail: `The case says ${DIRECTION_LABELS[s.direction!].toLowerCase()} ${showNumber(s.targetValue!, unit)}. The approved mandate says ${showNumber(clash.value, unit)}: “${clash.item.text}”`,
      serious: true,
    });
  }
  for (const w of input.work) {
    if (w.linked) continue;
    drifts.push({
      key: `WORK|${w.type}|${w.id}`,
      kind: "UNLINKED_WORK",
      title: `${w.ref} ${w.title}`,
      detail: w.type === "activity" ? "A person added this activity without linking it to an objective, obligation, mandate item or risk." : "This growth initiative comes from a finding, not from an objective in the case.",
      serious: false,
      ...(w.type === "activity" ? { activityId: w.id } : {}),
    });
  }
  return drifts;
}

/**
 * "Change the case" isn't finished until a new version is locked. Locking one changes the drift's key, so while the old
 * key still matches, the case hasn't really been changed.
 */
export function isOpen(decision: { choice: DriftChoice } | null): boolean {
  return !decision || decision.choice === "CHANGE_CASE";
}
