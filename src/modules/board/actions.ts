"use server";

import { refresh } from "next/cache";
import type { ActivityProgress, ReadinessStatus } from "@/generated/prisma/enums";
import type { ActionState } from "@/modules/assessment/actions";
import { PlanningError } from "@/modules/planning/errors";
import { assignOwner } from "@/modules/planning/owners";
import { setActivityProgress } from "@/modules/planning/plan";
import { moveReadinessItem } from "@/modules/planning/readiness";
import { AccessDeniedError } from "@/security/access";
import { getCurrentUser } from "@/security/session";

/**
 * Move one card on the deal board. Only plan activities and Day 1 items can be moved: an approval is decided on its
 * own page, next to its evidence. The services re-check the person's role and every rule.
 */
export async function moveCardAction(acquisitionId: string, type: "activity" | "readiness", id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const to = String(form.get("to") ?? "");
  const note = String(form.get("note") ?? "");
  if (type !== "activity" && type !== "readiness") return { error: "This card can't be moved." };
  return handle(async () => {
    if (type === "activity") await setActivityProgress(user.id, acquisitionId, id, { progress: to as ActivityProgress, note });
    else await moveReadinessItem(user.id, acquisitionId, id, { status: to as ReadinessStatus, note });
  });
}

/** Name the person responsible for a plan activity or Day 1 item, or nobody. */
export async function assignOwnerAction(acquisitionId: string, type: "activity" | "readiness", id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (type !== "activity" && type !== "readiness") return { error: "This card can't be assigned." };
  return handle(() => assignOwner(user.id, acquisitionId, type, id, String(form.get("ownerId") ?? "") || null));
}

async function handle(run: () => Promise<void>): Promise<ActionState> {
  try {
    await run();
  } catch (e) {
    if (e instanceof PlanningError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Your role on this acquisition can't do this." };
    throw e;
  }
  refresh();
  return {};
}
