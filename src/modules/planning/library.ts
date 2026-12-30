import rulesJson from "../../../library/integration/activity-rules.v3.json";
import mandateJson from "../../../library/integration/mandate.v1.json";
import tomJson from "../../../library/integration/operating-model.v1.json";

/** The planning methodology, read from /library: phases, activity rules, starter mandate, operating model choices. */
export type Phase = "PRE_CLOSE" | "DAY_1" | "DAYS_1_30" | "DAYS_31_60" | "DAYS_61_100";
export type Priority = "CRITICAL" | "HIGH" | "NORMAL";
export type TriggerType = "ALWAYS" | "RISK" | "MATURITY" | "THESIS_OBJECTIVE" | "MANDATE" | "TOM" | "OBLIGATION" | "KEY_ROLE" | "RETENTION";

export type Rule = {
  key: string;
  trigger: TriggerType;
  when?: string;
  workstream?: string;
  phase?: Phase;
  startDay?: number;
  durationDays: number;
  priority: Priority;
  mandatory: boolean;
  ownerRole: string;
  title: string;
  description?: string;
  successCriteria: string;
  /** Illustrative estimates (rules v2): person-days of effort and external cost in GBP. */
  effortDays: number;
  costGbp: number;
  phaseByUrgency?: Record<string, Phase>;
  phaseByGap?: Record<string, Phase>;
  defaultEndDayByKind?: Record<string, number>;
};

export const RULES_VERSION: string = rulesJson.version;
export const PHASES = rulesJson.phases as { key: Phase; label: string; from: number; to: number }[];
export const RULES = rulesJson.rules as Rule[];
export const MANDATE_VERSION: string = mandateJson.version;
export const MANDATE_LIBRARY = mandateJson.items as { key: string; kind: "MANDATORY" | "EXPECTATION"; workstream: string; text: string }[];
export const TOM_APPROACHES = tomJson.approaches as { key: "RETAIN" | "ASSESS" | "ALIGN" | "DEVELOP"; label: string; description: string }[];

export function phase(key: Phase) {
  return PHASES.find((p) => p.key === key)!;
}

export function phaseLabel(key: Phase): string {
  return phase(key).label;
}

/** The phase a day falls in. Days before the pre-close window count as pre-close; after day 100, the last phase. */
export function phaseForDay(day: number): Phase {
  if (day < 0) return "PRE_CLOSE";
  return PHASES.find((p) => day >= p.from && day <= p.to)?.key ?? "DAYS_61_100";
}
