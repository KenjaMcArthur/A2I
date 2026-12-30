import type { DealStage } from "@/generated/prisma/enums";
import { PlanningError } from "./errors";

/** Stages at which a deal is paused or closed, in the words used in messages. */
const PAUSED_OR_CLOSED: Partial<Record<DealStage, string>> = { ON_HOLD: "on hold", ABANDONED: "abandoned", ARCHIVED: "archived" };

/** "on hold", "abandoned" or "archived", or null for a live deal. */
export function pausedLabel(stage: DealStage): string | null {
  return PAUSED_OR_CLOSED[stage] ?? null;
}

/** Work can't be moved on the deal board while the deal is paused or closed. */
export function refuseIfPaused(stage: DealStage) {
  const paused = pausedLabel(stage);
  if (paused) throw new PlanningError(`The deal is ${paused}, so its work can't be moved.`);
}
