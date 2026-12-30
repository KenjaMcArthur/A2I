import type { AcquisitionRole, Confidentiality, DealStage } from "@/generated/prisma/enums";

/**
 * Stage permissions (PRD FR-27, decision D-19): what a role may see depends on how far the deal has gone.
 *
 * - Acquired leadership (the target's own managers) must not see the acquirer's deal work before completion.
 *   Even after completion, a person has to release their access: it is never opened automatically.
 * - Functional leads see controlled documents only from SPA signing; before that, shared documents only.
 *   Restricted documents stay with the deal team (Integration Manager, Portfolio Director, M&A team).
 * - The HR lead (D-34) sees HR and people documents and shared ones at every stage, never price or other deal papers.
 *
 * This file is the one place these rules live, so they can be read and tested together. A future legally
 * approved clean team would be one more row here.
 */

/** Roles that can open an acquisition only after a person releases their access (after completion). */
export const NEEDS_RELEASE: AcquisitionRole[] = ["ACQUIRED_LEADERSHIP"];

const SPA_OR_LATER: DealStage[] = ["SPA_SIGNED", "COMPLETED", "POST_CLOSE", "PLAN_APPROVED"];
const COMPLETION_OR_LATER: DealStage[] = ["COMPLETED", "POST_CLOSE", "PLAN_APPROVED"];

export type StagesReached = { spaSigned: boolean; completed: boolean };

/**
 * Which gates the deal has passed: its current stage or any stage recorded in its history counts, so a deal put
 * on hold after signing still counts as signed.
 */
export function stagesReached(current: DealStage, recorded: DealStage[] = []): StagesReached {
  const all = [current, ...recorded];
  return {
    spaSigned: all.some((s) => SPA_OR_LATER.includes(s)),
    completed: all.some((s) => COMPLETION_OR_LATER.includes(s)),
  };
}

/** Document confidentiality levels a role may see at this point in the deal. */
export function visibleConfidentiality(role: AcquisitionRole, reached: StagesReached): Confidentiality[] {
  switch (role) {
    case "INTEGRATION_MANAGER":
    case "PORTFOLIO_DIRECTOR":
    case "MA_TEAM":
      return ["RESTRICTED", "CONTROLLED", "PEOPLE", "SHARED"];
    case "FUNCTIONAL_LEAD":
      return reached.spaSigned ? ["CONTROLLED", "SHARED"] : ["SHARED"];
    case "HR_LEAD":
      return ["PEOPLE", "SHARED"];
    case "ACQUIRED_LEADERSHIP":
    case "VIEWER":
      return ["SHARED"];
  }
}

/** Access for a NEEDS_RELEASE role can be released only once the deal has completed. */
export function canReleaseAccess(reached: StagesReached): boolean {
  return reached.completed;
}

/** Plain words for each level, used on the Documents page. */
export const CONFIDENTIALITY_LABELS: Record<Confidentiality, string> = {
  RESTRICTED: "Restricted (deal team only)",
  CONTROLLED: "Controlled (plus functional leads from SPA signing)",
  PEOPLE: "HR and people (deal team and HR lead only)",
  SHARED: "Shared (everyone on the acquisition)",
};
