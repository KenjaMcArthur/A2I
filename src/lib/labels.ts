import type { AcquisitionRole, Confidence, DealStage, FactStatus, RunStatus, SourceType } from "@/generated/prisma/enums";

/** Plain-English labels for deal stages (PRD FR-23), in lifecycle order. */
export const DEAL_STAGE_LABELS: Record<DealStage, string> = {
  LOI: "Letter of intent",
  DUE_DILIGENCE: "Due diligence",
  INVESTMENT_APPROVAL: "Investment approval",
  SPA_SIGNED: "SPA signed",
  COMPLETED: "Completed",
  POST_CLOSE: "Post-close",
  PLAN_APPROVED: "Plan approved",
  ON_HOLD: "On hold",
  ABANDONED: "Abandoned",
  ARCHIVED: "Archived",
};

/** The main path through the lifecycle, used for the stage timeline. */
export const LIFECYCLE_PATH: DealStage[] = [
  "LOI",
  "DUE_DILIGENCE",
  "INVESTMENT_APPROVAL",
  "SPA_SIGNED",
  "COMPLETED",
  "POST_CLOSE",
  "PLAN_APPROVED",
];

export const ROLE_LABELS: Record<AcquisitionRole, string> = {
  INTEGRATION_MANAGER: "Integration Manager",
  PORTFOLIO_DIRECTOR: "Portfolio Director",
  HR_LEAD: "HR lead",
  MA_TEAM: "M&A team",
  FUNCTIONAL_LEAD: "Functional lead",
  ACQUIRED_LEADERSHIP: "Acquired leadership",
  VIEWER: "Viewer",
};

/** PRD section 3: audited facts, management figures, estimates, assumptions and unknowns are kept apart. */
export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  AUDITED: "Audited",
  MANAGEMENT: "Management figure",
  ESTIMATE: "Estimate",
  ASSUMPTION: "Assumption",
  UNKNOWN: "Source type unclear",
  CALCULATED: "Calculated by the financial engine",
};

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  HIGH: "High confidence",
  MEDIUM: "Medium confidence",
  LOW: "Low confidence",
};

export const FACT_STATUS_LABELS: Record<FactStatus, string> = {
  PROPOSED: "Awaiting review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  SUPERSEDED: "Superseded",
};

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  RUNNING: "Running",
  SUCCEEDED: "Completed",
  FAILED: "Failed",
};
