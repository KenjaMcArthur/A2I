import { db } from "@/lib/db";
import type { ChangeDifficulty } from "@/generated/prisma/enums";
import { PeopleError, requirePeopleAccess, requirePeopleEditor } from "./access";
import { DIFFICULTIES, TEAMS } from "./change-plan";

/**
 * The change list (D-34). The Integration Manager describes a change, the HR lead rates its effect on people, and the
 * Portfolio Director approves only those that alter the mandate. Any edit takes back the rating and the approval.
 */
export type ChangeInput = { title: string; teams: string[]; startDay: number; altersMandate: boolean; leadersConcern: string };

const CHANGED = "This change was edited since you opened the page. Read it again first.";

function clean(input: ChangeInput) {
  const data = {
    title: input.title.trim().slice(0, 300),
    teams: TEAMS.map((t) => t.key).filter((k) => input.teams.includes(k)),
    startDay: input.startDay,
    altersMandate: input.altersMandate,
    leadersConcern: input.leadersConcern.trim().slice(0, 2000) || null,
  };
  if (!data.title) throw new PeopleError("Say what changes.");
  if (data.teams.length === 0) throw new PeopleError("Choose at least one team.");
  if (!Number.isInteger(data.startDay) || data.startDay < -180 || data.startDay > 180) throw new PeopleError("Enter the start as days from completion, from -180 to 180. 0 is Day 1.");
  return data;
}

async function requireDescriber(actorId: string, acquisitionId: string) {
  const access = await requirePeopleAccess(actorId, acquisitionId);
  if (!access.canDescribeChange) throw new PeopleError("Only the Integration Manager describes changes.");
}

async function load(acquisitionId: string, id: string) {
  const c = await db.changeImpact.findFirst({ where: { id, acquisitionId } });
  if (!c) throw new PeopleError("Change not found.");
  return c;
}

export async function addChange(actorId: string, acquisitionId: string, input: ChangeInput) {
  await requireDescriber(actorId, acquisitionId);
  const data = clean(input);
  return db.$transaction(async (tx) => {
    const c = await tx.changeImpact.create({ data: { ...data, acquisitionId, createdById: actorId } });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "change.described", entityType: "ChangeImpact", entityId: c.id, after: data } });
    return c;
  });
}

export async function editChange(actorId: string, acquisitionId: string, id: string, version: number, input: ChangeInput) {
  await requireDescriber(actorId, acquisitionId);
  const b = await load(acquisitionId, id);
  const data = clean(input);
  await db.$transaction(async (tx) => {
    const { count } = await tx.changeImpact.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 }, difficulty: null, support: null, ratedById: null, ratedAt: null, approvedById: null, approvedAt: null },
    });
    if (count === 0) throw new PeopleError(CHANGED);
    const before = { title: b.title, teams: b.teams, startDay: b.startDay, altersMandate: b.altersMandate, leadersConcern: b.leadersConcern, difficulty: b.difficulty, support: b.support };
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "change.edited", entityType: "ChangeImpact", entityId: id, before, after: data } });
  });
}

/** HR says how hard the change will be for people and what support they get. Rating again takes back an approval. */
export async function rateChange(actorId: string, acquisitionId: string, id: string, version: number, input: { difficulty: ChangeDifficulty; support: string }) {
  await requirePeopleEditor(actorId, acquisitionId);
  const c = await load(acquisitionId, id);
  const support = input.support.trim().slice(0, 2000);
  if (!Object.hasOwn(DIFFICULTIES, input.difficulty)) throw new PeopleError("Choose how hard this will be.");
  if (!support) throw new PeopleError("Say what support people get.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.changeImpact.updateMany({ where: { id, version }, data: { version: { increment: 1 }, difficulty: input.difficulty, support, ratedById: actorId, ratedAt: new Date(), approvedById: null, approvedAt: null } });
    if (count === 0) throw new PeopleError(CHANGED);
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "change.rated", entityType: "ChangeImpact", entityId: id, before: { difficulty: c.difficulty, support: c.support }, after: { title: c.title, difficulty: input.difficulty, support } } });
  });
}

export async function approveChange(actorId: string, acquisitionId: string, id: string, version: number) {
  const { role } = await requirePeopleAccess(actorId, acquisitionId);
  if (role !== "PORTFOLIO_DIRECTOR") throw new PeopleError("Only a Portfolio Director approves a change to the mandate.");
  const c = await load(acquisitionId, id);
  if (!c.altersMandate) throw new PeopleError("This change doesn't alter the mandate, so it needs no approval.");
  if (!c.ratedAt) throw new PeopleError("HR has to rate this change first.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.changeImpact.updateMany({ where: { id, version, approvedAt: null }, data: { approvedById: actorId, approvedAt: new Date() } });
    if (count === 0) throw new PeopleError(CHANGED);
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "change.approved", entityType: "ChangeImpact", entityId: id, after: { title: c.title } } });
  });
}

export async function removeChange(actorId: string, acquisitionId: string, id: string) {
  await requireDescriber(actorId, acquisitionId);
  const c = await load(acquisitionId, id);
  await db.$transaction([
    db.changeImpact.delete({ where: { id } }),
    db.auditEvent.create({ data: { acquisitionId, actorId, action: "change.removed", entityType: "ChangeImpact", entityId: id, before: { title: c.title, teams: c.teams, startDay: c.startDay, difficulty: c.difficulty, support: c.support }, after: { title: c.title } } }),
  ]);
}
