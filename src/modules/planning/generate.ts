import { workstreamName } from "@/modules/assessment/library";
import { impactsOf, scoreRisk } from "@/modules/assessment/scoring";
import { PHASES, RULES, type Phase, type Priority, type Rule } from "./library";

/**
 * The planning engine (PRD section 5, FR-10). A pure function: approved records in, draft activities out.
 * No AI and no database here, so the same inputs always give the same plan, and it is easy to test.
 *
 * Each rule in library/integration/activity-rules.v1.json says what triggers it. Every draft activity keeps
 * the rule and the record it came from (ruleKey, sourceType, sourceId), so a person can see why it exists.
 * Callers pass APPROVED records only; this function does not check statuses.
 */
export type ApprovedRisk = {
  id: string;
  workstream: string;
  title: string;
  mitigation: string;
  ownerRole: string | null;
  likelihood: number;
  urgency: number;
  impactFinancial: number | null;
  impactOperational: number | null;
  impactLegal: number | null;
  impactTechnology: number | null;
  impactReputation: number | null;
  impactPeople: number | null;
  impactStrategic: number | null;
};
export type ApprovedMaturity = { id: string; workstream: string; currentLevel: number | null; targetLevel: number | null; rationale: string; targetReason: string | null };
export type ApprovedObjective = { id: string; title: string; detail: string; successMeasure: string | null };
export type ApprovedMandate = { id: string; kind: "MANDATORY" | "EXPECTATION"; workstream: string; text: string };
export type ApprovedTom = { id: string; workstream: string; approach: "RETAIN" | "ASSESS" | "ALIGN" | "DEVELOP"; decisionRights: string; rationale: string };

export type PlanInputs = {
  risks: ApprovedRisk[];
  maturity: ApprovedMaturity[];
  objectives: ApprovedObjective[];
  mandate: ApprovedMandate[];
  tom: ApprovedTom[];
};

export type SourceType = "ALWAYS" | "RISK" | "MATURITY" | "THESIS_OBJECTIVE" | "MANDATE" | "TOM";

export type DraftActivity = {
  ruleKey: string;
  sourceType: SourceType;
  /** The triggering record's id; "ALWAYS" for standard activities that every plan gets. */
  sourceId: string;
  title: string;
  description: string | null;
  workstream: string;
  phase: Phase;
  startDay: number;
  durationDays: number;
  priority: Priority;
  mandatory: boolean;
  ownerRole: string;
  successCriteria: string;
};

/** Replace {name} placeholders. A missing value becomes empty text; doubled spaces are tidied up. */
export function fillTemplate(template: string, values: Record<string, string | number | null | undefined>): string {
  return template
    .replace(/\{(\w+)\}/g, (_, key: string) => {
      const v = values[key];
      return v === null || v === undefined ? "" : String(v);
    })
    .replace(/\s{2,}/g, " ")
    .trim();
}

const noFullStop = (s: string) => s.trim().replace(/\.$/, "");

function rule(key: string): Rule {
  const r = RULES.find((x) => x.key === key);
  if (!r) throw new Error(`Activity rule ${key} is missing from the library.`);
  return r;
}

function startOf(phase: Phase): number {
  return PHASES.find((p) => p.key === phase)!.from;
}

function draft(r: Rule, sourceType: SourceType, sourceId: string, workstream: string, phase: Phase, values: Record<string, string | number | null | undefined>): DraftActivity {
  // Rules with a fixed phase may give a start day; otherwise the activity starts when its phase starts.
  const startDay = r.phase === phase && r.startDay !== undefined ? r.startDay : startOf(phase);
  return {
    ruleKey: r.key,
    sourceType,
    sourceId,
    title: fillTemplate(r.title, values),
    description: r.description ? fillTemplate(r.description, values) || null : null,
    workstream,
    phase,
    startDay,
    durationDays: r.durationDays,
    priority: r.priority,
    mandatory: r.mandatory,
    ownerRole: fillTemplate(r.ownerRole, values) || "Integration Manager",
    successCriteria: fillTemplate(r.successCriteria, values),
  };
}

/** Does this risk need a mitigation activity? Yes if its band is High or it is flagged for escalation. */
export function riskNeedsActivity(r: ApprovedRisk): boolean {
  const s = scoreRisk({ likelihood: r.likelihood, urgency: r.urgency, impacts: impactsOf(r) });
  return s.band === "HIGH" || s.escalate;
}

/** The maturity gap that drives the phase: "unknown" when the current level is Unknown, otherwise 1, 2 or 3+. */
export function maturityGap(m: ApprovedMaturity): string | null {
  if (m.targetLevel === null) return null; // no approved target, nothing to plan
  if (m.currentLevel === null) return "unknown";
  const gap = m.targetLevel - m.currentLevel;
  if (gap <= 0) return null;
  return String(Math.min(gap, 3));
}

const PRIORITY_ORDER: Record<Priority, number> = { CRITICAL: 0, HIGH: 1, NORMAL: 2 };

/** Plan order: earliest start first, then most important, then a stable tie-break so the order never changes. */
export function compareDrafts(a: DraftActivity, b: DraftActivity): number {
  return (
    a.startDay - b.startDay ||
    PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
    a.ruleKey.localeCompare(b.ruleKey) ||
    a.workstream.localeCompare(b.workstream) ||
    a.sourceId.localeCompare(b.sourceId)
  );
}

export function generatePlan(inputs: PlanInputs): DraftActivity[] {
  const out: DraftActivity[] = [];

  for (const r of RULES.filter((x) => x.trigger === "ALWAYS")) {
    out.push(draft(r, "ALWAYS", "ALWAYS", r.workstream!, r.phase!, {}));
  }

  const mandateRule = rule("MANDATE-DELIVER");
  for (const m of inputs.mandate.filter((x) => x.kind === "MANDATORY")) {
    out.push(draft(mandateRule, "MANDATE", m.id, m.workstream, mandateRule.phase!, { text: noFullStop(m.text) }));
  }

  const riskRule = rule("RISK-MITIGATE");
  for (const r of inputs.risks.filter(riskNeedsActivity)) {
    const phase = riskRule.phaseByUrgency![String(r.urgency)];
    out.push(
      draft(riskRule, "RISK", r.id, r.workstream, phase, {
        title: noFullStop(r.title),
        mitigation: r.mitigation,
        ownerRole: r.ownerRole ?? "Integration Manager",
      }),
    );
  }

  const maturityRule = rule("MATURITY-RAISE");
  for (const m of inputs.maturity) {
    const gap = maturityGap(m);
    if (!gap) continue;
    const phase = maturityRule.phaseByGap![gap];
    out.push(
      draft(maturityRule, "MATURITY", m.id, m.workstream, phase, {
        name: workstreamName(m.workstream),
        current: m.currentLevel ?? "Unknown",
        target: m.targetLevel,
        rationale: m.rationale,
        targetReason: m.targetReason ?? "not recorded",
      }),
    );
  }

  const objectiveRule = rule("THESIS-OBJECTIVE");
  for (const o of inputs.objectives) {
    out.push(
      draft(objectiveRule, "THESIS_OBJECTIVE", o.id, objectiveRule.workstream!, objectiveRule.phase!, {
        title: noFullStop(o.title),
        detail: o.detail,
        measure: o.successMeasure ?? "a measure still to be agreed",
      }),
    );
  }

  const tomRules: Record<string, Rule | undefined> = { ALIGN: rule("TOM-ALIGN"), ASSESS: rule("TOM-ASSESS"), DEVELOP: rule("TOM-DEVELOP") };
  for (const t of inputs.tom) {
    const r = tomRules[t.approach];
    if (!r) continue; // RETAIN: the function stays as it is, so nothing to do
    out.push(draft(r, "TOM", t.id, t.workstream, r.phase!, { name: workstreamName(t.workstream), rationale: t.rationale, decisionRights: t.decisionRights }));
  }

  return out.sort(compareDrafts);
}
