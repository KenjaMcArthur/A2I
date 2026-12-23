"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import type { ActionState } from "@/modules/assessment/actions";
import { setSlideTitle, setSlidesIncluded, StudioError } from "./studio";
import { approveDeckVersion } from "./service";

/** Runs a Studio change and turns the expected refusals into plain messages. */
async function run(denied: string, work: (userId: string) => Promise<string>): Promise<ActionState> {
  const user = await getCurrentUser();
  try {
    const message = await work(user.id);
    refresh();
    return { message };
  } catch (e) {
    if (e instanceof StudioError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: denied };
    throw e;
  }
}

const EDITORS_ONLY = "Only an Integration Manager or Portfolio Director of this acquisition can change the deck.";

export async function setSlideTitleAction(acquisitionId: string, slideNumber: number, _prev: ActionState, form: FormData): Promise<ActionState> {
  const reset = form.get("intent") === "reset";
  return run(EDITORS_ONLY, (userId) => setSlideTitle(userId, acquisitionId, slideNumber, reset ? "" : String(form.get("title") ?? "")));
}

/** One slide's checkbox, or a whole section's "Include all" / "Leave out all". */
export async function setIncludedAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const slides = String(form.get("slides") ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  const included = form.get("included") === "true";
  return run(EDITORS_ONLY, (userId) => setSlidesIncluded(userId, acquisitionId, slides, included));
}

export async function approveDeckAction(acquisitionId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return run("Only the Portfolio Director can approve the deck.", (userId) => approveDeckVersion(userId, acquisitionId, String(form.get("note") ?? "")));
}
