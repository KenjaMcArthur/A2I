import workstreamsJson from "../../../library/workstreams/workstreams.v1.json";
import questionsJson from "../../../library/questionnaires/due-diligence.v2.json";
import assessmentJson from "../../../library/assessment/assessment.v1.json";

/**
 * The assessment methodology, read from /library (data, not code), so it can change without touching the app.
 * Workstreams, due diligence questions, risk scoring rules and maturity levels all live there.
 */
export type Workstream = { key: string; name: string };
export type LibraryQuestion = {
  key: string;
  workstream: string;
  priority: "CRITICAL" | "HIGH" | "NORMAL";
  text: string;
  guidance: string;
  relatedFields: string[];
};
export type RiskBand = "LOW" | "MEDIUM" | "HIGH";

export const WORKSTREAMS_VERSION: string = workstreamsJson.version;
export const QUESTIONNAIRE_VERSION: string = questionsJson.version;
export const ASSESSMENT_VERSION: string = assessmentJson.version;

export const WORKSTREAMS = workstreamsJson.workstreams as Workstream[];
/** The four workstreams whose maturity ratings slide 8 needs, and which the AI prompt marks as priority. Not the questionnaires: those cover all 16. */
export const PRIORITY_WORKSTREAMS = workstreamsJson.milestone3Priority as string[];
export const LIBRARY_QUESTIONS = questionsJson.questions as LibraryQuestion[];

export const RISK_SCORING = assessmentJson.riskScoring as {
  formula: string;
  impactDimensions: { key: ImpactKey; label: string }[];
  thresholdsStatus: string;
  thresholdsNote: string;
  bands: { band: RiskBand; label: string; min: number; max: number }[];
  escalateWhen: string;
};
export const MATURITY_LEVELS = assessmentJson.maturityLevels as { level: number | null; label: string; description: string }[];

export type ImpactKey = "financial" | "operational" | "legal" | "technology" | "reputation" | "people" | "strategic";

const workstreamByKey = new Map(WORKSTREAMS.map((w) => [w.key, w]));

export function workstreamName(key: string): string {
  return workstreamByKey.get(key)?.name ?? key;
}

export function isWorkstream(key: string): boolean {
  return workstreamByKey.has(key);
}

export function maturityLabel(level: number | null | undefined): string {
  return MATURITY_LEVELS.find((m) => m.level === (level ?? null))?.label ?? "Unknown";
}
