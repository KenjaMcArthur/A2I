import { RISK_SCORING, type ImpactKey, type RiskBand } from "./library";

/**
 * Risk scoring (PRD section 4, FR-07). Deterministic and tested: the AI never scores a risk.
 *
 *   score = likelihood x highest relevant impact      (each on a 1 to 5 scale, so 1 to 25)
 *
 * The bands (Low, Medium, High) are ILLUSTRATIVE defaults from library/assessment (decision D-12).
 * Confidence is shown next to the score but never lowers it: "low confidence does not reduce severity".
 */
export type RiskScores = {
  likelihood: number;
  urgency: number;
  impacts: Partial<Record<ImpactKey, number | null>>;
};

export type RiskScore = {
  score: number;
  band: RiskBand;
  bandLabel: string;
  highestImpact: number;
  highestImpactDimensions: ImpactKey[];
  escalate: boolean;
  formula: string;
  thresholdsIllustrative: boolean;
};

export class InvalidRiskScoreError extends RangeError {}

function checkScale(name: string, value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 5) throw new InvalidRiskScoreError(`${name} must be a whole number from 1 to 5.`);
}

export function scoreRisk({ likelihood, urgency, impacts }: RiskScores): RiskScore {
  checkScale("Likelihood", likelihood);
  checkScale("Urgency", urgency);
  const rated = Object.entries(impacts).filter((e): e is [ImpactKey, number] => e[1] !== null && e[1] !== undefined);
  if (rated.length === 0) throw new InvalidRiskScoreError("Rate at least one impact dimension.");
  for (const [key, value] of rated) checkScale(`${key} impact`, value);

  const highestImpact = Math.max(...rated.map(([, v]) => v));
  const score = likelihood * highestImpact;
  const band = RISK_SCORING.bands.find((b) => score >= b.min && score <= b.max)!;
  return {
    score,
    band: band.band,
    bandLabel: band.label,
    highestImpact,
    highestImpactDimensions: rated.filter(([, v]) => v === highestImpact).map(([k]) => k),
    escalate: band.band === "HIGH" || urgency === 5,
    formula: `${likelihood} (likelihood) x ${highestImpact} (highest impact) = ${score}`,
    thresholdsIllustrative: RISK_SCORING.thresholdsStatus === "ILLUSTRATIVE",
  };
}

/** The seven impact columns of a Risk row, as a map for scoreRisk. */
export function impactsOf(r: {
  impactFinancial: number | null;
  impactOperational: number | null;
  impactLegal: number | null;
  impactTechnology: number | null;
  impactReputation: number | null;
  impactPeople: number | null;
  impactStrategic: number | null;
}): Record<ImpactKey, number | null> {
  return {
    financial: r.impactFinancial,
    operational: r.impactOperational,
    legal: r.impactLegal,
    technology: r.impactTechnology,
    reputation: r.impactReputation,
    people: r.impactPeople,
    strategic: r.impactStrategic,
  };
}

/** Sort order for a register: highest score first, then most urgent, then title. */
export function compareRisks(a: { score: number; urgency: number; title: string }, b: { score: number; urgency: number; title: string }) {
  return b.score - a.score || b.urgency - a.urgency || a.title.localeCompare(b.title);
}
