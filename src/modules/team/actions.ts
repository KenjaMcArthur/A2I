"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/security/session";
import { AccessDeniedError } from "@/security/access";
import { AcquisitionRole, Confidentiality } from "@/generated/prisma/enums";
import { ROLE_LABELS } from "@/lib/labels";
import type { ActionState } from "@/modules/assessment/actions";
import { addMember, changeRole, releaseAccess, removeMember, setDocumentConfidentiality, TeamChangeRejectedError } from "./service";

const ROLES = Object.values(AcquisitionRole) as string[];
const LEVELS = Object.values(Confidentiality) as string[];

/** Runs a team change and turns the expected refusals into plain messages. */
async function run(work: () => Promise<string>): Promise<ActionState> {
  try {
    const message = await work();
    refresh();
    return { message };
  } catch (e) {
    if (e instanceof TeamChangeRejectedError) return { error: e.message };
    if (e instanceof AccessDeniedError) return { error: "Only an Integration Manager or Portfolio Director of this acquisition can change the team." };
    throw e;
  }
}

function roleFrom(formData: FormData): AcquisitionRole | null {
  const role = String(formData.get("role") ?? "");
  return ROLES.includes(role) ? (role as AcquisitionRole) : null;
}

export async function addMemberAction(acquisitionId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const role = roleFrom(formData);
  const userId = String(formData.get("userId") ?? "");
  if (!userId || !role) return { error: "Choose a person and a role." };
  return run(async () => `Added ${await addMember(user.id, acquisitionId, userId, role)} as ${ROLE_LABELS[role]}.`);
}

export async function changeRoleAction(acquisitionId: string, userId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const role = roleFrom(formData);
  if (!role) return { error: "Choose a role." };
  return run(async () => `${await changeRole(user.id, acquisitionId, userId, role)} is now ${ROLE_LABELS[role]}.`);
}

export async function removeMemberAction(acquisitionId: string, userId: string, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return run(async () => `Removed ${await removeMember(user.id, acquisitionId, userId)}.`);
}

export async function releaseAccessAction(acquisitionId: string, userId: string, _prev: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  return run(async () => `Access released for ${await releaseAccess(user.id, acquisitionId, userId)}.`);
}

export async function setConfidentialityAction(acquisitionId: string, documentId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const level = String(formData.get("confidentiality") ?? "");
  if (!LEVELS.includes(level)) return { error: "Choose a level." };
  return run(async () => {
    await setDocumentConfidentiality(user.id, acquisitionId, documentId, level as Confidentiality);
    return "Saved.";
  });
}
