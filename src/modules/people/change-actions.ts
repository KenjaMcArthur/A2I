"use server";

import type { ChangeDifficulty, MessageAudience } from "@/generated/prisma/enums";
import type { ActionState } from "@/modules/assessment/actions";
import { PeopleError } from "./access";
import { handle, text, wholeNumber } from "./action-helpers";
import { STATEMENTS } from "./change-plan";
import { addChange, approveChange, editChange, rateChange, removeChange } from "./changes";
import { recordCheckIn, removeCheckIn, setCheckInAction } from "./check-ins";
import { addMessage, checkMessage, decideMessage, editMessage, removeMessage, shareMessage } from "./messages";

/** Server actions for messages, changes and staff check-ins. The services re-check the person's role and every rule. */
function required(form: FormData, name: string, what: string): number {
  const n = wholeNumber(form, name, what);
  if (n === null) throw new PeopleError(`Enter ${what} as a whole number.`);
  return n;
}

export async function saveMessageAction(acquisitionId: string, id: string | null, version: number, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle(async (userId) => {
    const input = {
      audience: text(form, "audience") as MessageAudience,
      title: text(form, "title"),
      body: text(form, "body"),
      likelyQuestions: text(form, "likelyQuestions"),
      senderRole: text(form, "senderRole"),
      day: required(form, "day", "the date"),
    };
    if (id) await editMessage(userId, acquisitionId, id, version, input);
    else await addMessage(userId, acquisitionId, input);
    return "Saved as a draft. HR checks it next.";
  });
}

export async function checkMessageAction(acquisitionId: string, id: string, version: number, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => checkMessage(userId, acquisitionId, id, version, text(form, "decision") === "CHECKED" ? "CHECKED" : "RETURNED", text(form, "note")));
}

export async function decideMessageAction(acquisitionId: string, id: string, version: number, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => decideMessage(userId, acquisitionId, id, version, text(form, "decision") === "APPROVED" ? "APPROVED" : "RETURNED", text(form, "note")));
}

export async function shareMessageAction(acquisitionId: string, id: string, share: boolean): Promise<ActionState> {
  return handle((userId) => shareMessage(userId, acquisitionId, id, share));
}

export async function removeMessageAction(acquisitionId: string, id: string): Promise<ActionState> {
  return handle((userId) => removeMessage(userId, acquisitionId, id));
}

export async function saveChangeAction(acquisitionId: string, id: string | null, version: number, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle(async (userId) => {
    const input = {
      title: text(form, "title"),
      teams: form.getAll("teams").map(String),
      startDay: required(form, "startDay", "the start"),
      altersMandate: form.get("altersMandate") === "on",
      leadersConcern: text(form, "leadersConcern"),
    };
    if (id) await editChange(userId, acquisitionId, id, version, input);
    else await addChange(userId, acquisitionId, input);
    return "Saved. HR rates it next.";
  });
}

export async function rateChangeAction(acquisitionId: string, id: string, version: number, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => rateChange(userId, acquisitionId, id, version, { difficulty: text(form, "difficulty") as ChangeDifficulty, support: text(form, "support") }));
}

export async function approveChangeAction(acquisitionId: string, id: string, version: number): Promise<ActionState> {
  return handle((userId) => approveChange(userId, acquisitionId, id, version));
}

export async function removeChangeAction(acquisitionId: string, id: string): Promise<ActionState> {
  return handle((userId) => removeChange(userId, acquisitionId, id));
}

export async function recordCheckInAction(acquisitionId: string, day: number, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => {
    const count = (key: string, part: string) => required(form, `${key}-${part}`, "each total");
    const totals = Object.fromEntries(STATEMENTS.map(({ key }) => [key, { agree: count(key, "agree"), neutral: count(key, "neutral"), disagree: count(key, "disagree") }]));
    return recordCheckIn(userId, acquisitionId, { day, responses: required(form, "responses", "the number of people who answered"), totals });
  });
}

export async function removeCheckInAction(acquisitionId: string, id: string): Promise<ActionState> {
  return handle((userId) => removeCheckIn(userId, acquisitionId, id));
}

export async function setCheckInActionAction(acquisitionId: string, id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return handle((userId) => setCheckInAction(userId, acquisitionId, id, text(form, "action")));
}
