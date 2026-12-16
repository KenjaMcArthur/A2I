import type { AcquisitionRole, DealStage } from "@/generated/prisma/enums";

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
  MA_TEAM: "M&A team",
  FUNCTIONAL_LEAD: "Functional lead",
  ACQUIRED_LEADERSHIP: "Acquired leadership",
  VIEWER: "Viewer",
};
