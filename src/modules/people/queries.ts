import { db } from "@/lib/db";
import { PROMPT_VERSION } from "@/ai/prompts/propose-key-roles.v1";
import { workstreamName } from "@/modules/assessment/library";
import { isSpreadsheet } from "@/modules/documents/service";
import { dayToDate } from "@/modules/planning/dependencies";
import { AccessDeniedError, citationsVisibleTo, PEOPLE_ROLES } from "@/security/access";
import { requirePeopleAccess } from "./access";
import { busyTeams, checkInTrend, mayApproveMessage, messageApprovers, orderWarnings, type CheckInTotals } from "./change-plan";
import { openCheckIns } from "./check-ins";
import { handoverNote, roleGaps, slideGaps } from "./gaps";
import { checksApply, EMPLOYMENT_CHECKS } from "./library";

/** Everything the People page shows. Throws "not found" for anyone who may not open it. */
export async function getPeople(actorId: string, acquisitionId: string) {
  const access = await requirePeopleAccess(actorId, acquisitionId);
  const { levels, acquisition } = access;
  const completion = acquisition.expectedCompletion;
  const visible = citationsVisibleTo(levels);
  const live = { status: { not: "SUPERSEDED" as const } };
  const [roles, everyRole, packages, checks, versions, members] = await Promise.all([
    db.keyRole.findMany({
      where: { acquisitionId, ...live, ...visible },
      include: { citations: { include: { chunk: { select: { locator: true, versionId: true, version: { select: { document: { select: { title: true } } } } } } } } },
      orderBy: [{ createdAt: "asc" }, { title: "asc" }],
    }),
    db.keyRole.count({ where: { acquisitionId, ...live } }),
    db.retentionPackage.findMany({ where: { acquisitionId, ...live, roles: { every: visible } }, include: { roles: { select: { id: true, title: true } } }, orderBy: { createdAt: "asc" } }),
    db.employmentCheck.findMany({ where: { acquisitionId }, include: { owner: { select: { name: true } } } }),
    db.documentVersion.findMany({
      where: { acquisitionId, parseStatus: "PARSED", document: { confidentiality: { in: levels } } },
      include: { document: { select: { title: true } }, runs: { where: { promptVersion: PROMPT_VERSION, status: "SUCCEEDED" }, select: { id: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.acquisitionMember.findMany({ where: { acquisitionId, role: { in: PEOPLE_ROLES } }, include: { user: { select: { id: true, name: true } } } }),
  ]);
  const ORDER = { PROPOSED: 1, APPROVED: 0, REJECTED: 2, SUPERSEDED: 3 } as const;
  const list = roles
    .map((r) => ({
      ...r,
      workstreamName: workstreamName(r.workstream),
      gaps: roleGaps(r),
      timing: handoverNote(r),
      offer: packages.find((p) => (p.status === "APPROVED" || p.status === "PROPOSED") && p.roles.some((x) => x.id === r.id))?.status ?? null,
      citations: r.citations.map((c) => ({ quote: c.quote, quoteVerified: c.quoteVerified, locator: c.chunk.locator, versionId: c.chunk.versionId, documentTitle: c.chunk.version.document.title })),
    }))
    // Critical gaps first, then other gaps, then the rest.
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || weight(b) - weight(a));
  const approved = list.filter((r) => r.status === "APPROVED");
  return {
    role: access.role,
    hasHrLead: access.hasHrLead,
    canEdit: access.canEdit,
    canApproveRetention: access.canApproveRetention,
    canDescribeChange: access.canDescribeChange,
    completion,
    roles: list,
    /** Roles that quote a document this person can't open. Shown as a count so the list never looks complete when it isn't. */
    hiddenRoles: everyRole - roles.length,
    packages,
    checks: EMPLOYMENT_CHECKS.flatMap((question) => {
      const c = checks.find((x) => x.libraryKey === question.key);
      return c ? [{ ...c, question, due: completion ? dayToDate(completion, c.dueDay) : null }] : [];
    }),
    checksApply: checksApply(acquisition.country),
    checksTotal: EMPLOYMENT_CHECKS.length,
    documents: versions.filter((v) => !isSpreadsheet(v)).map((v) => ({ versionId: v.id, title: v.document.title, alreadyRead: v.runs.length > 0 })),
    people: members.map((m) => m.user),
    summary: {
      approved: approved.length,
      waiting: list.filter((r) => r.status === "PROPOSED").length,
      criticalGaps: approved.filter((r) => r.critical && r.gaps.length > 0).length,
      checksAnswered: checks.filter((c) => c.answer).length,
      offersWaiting: packages.filter((p) => p.status === "PROPOSED").length,
    },
  };
}

function weight(r: { critical: boolean; gaps: string[] }) {
  return (r.critical ? 1 : 0) + (r.gaps.length ? 2 : 0);
}

export type People = Awaited<ReturnType<typeof getPeople>>;

/** What waits for this person on the People page, for the deal board and My actions. Empty for anyone who can't open it. */
export async function getPeopleWork(userId: string, acquisitionId: string) {
  let access;
  try {
    access = await requirePeopleAccess(userId, acquisitionId);
  } catch (e) {
    if (e instanceof AccessDeniedError) return null;
    throw e;
  }
  const visible = citationsVisibleTo(access.levels);
  const [roles, offers, checks, messages, changes, checkIns] = await Promise.all([
    db.keyRole.count({ where: { acquisitionId, status: "PROPOSED", ...visible } }),
    db.retentionPackage.count({ where: { acquisitionId, status: "PROPOSED", roles: { every: visible } } }),
    db.employmentCheck.findMany({ where: { acquisitionId }, select: { answer: true, ownerId: true, dueDay: true, owner: { select: { name: true } } } }),
    db.commsMessage.findMany({ where: { acquisitionId, status: { not: "APPROVED" } }, select: { status: true, returnNote: true, day: true, hrCheckedById: true } }),
    db.changeImpact.findMany({ where: { acquisitionId }, select: { ratedAt: true, altersMandate: true, approvedAt: true } }),
    openCheckIns(access.acquisition, new Date()),
  ]);
  const toApprove = messages.filter((m) => m.status === "CHECKED");
  return {
    ...access,
    roles,
    offers,
    checks,
    /** Drafts waiting for HR; the ones sent back wait for the Integration Manager instead. */
    messagesToCheck: messages.filter((m) => m.status === "DRAFT" && !m.returnNote).length,
    messagesReturned: messages.filter((m) => m.returnNote).length,
    messagesToApprove: toApprove.length,
    messagesForMe: toApprove.filter((m) => mayApproveMessage(m, access.role, userId)).length,
    messagesNeedDirector: toApprove.some((m) => !messageApprovers(m.day).includes("INTEGRATION_MANAGER")),
    changesToRate: changes.filter((c) => !c.ratedAt).length,
    changesToApprove: changes.filter((c) => c.ratedAt && c.altersMandate && !c.approvedAt).length,
    checkIns,
  };
}

/** My actions lines. The caller adds the deal's name. */
export async function getPeopleActions(userId: string, acquisitionId: string) {
  const work = await getPeopleWork(userId, acquisitionId);
  if (!work) return [];
  const href = `/acquisitions/${acquisitionId}/people`;
  const mine = work.checks.filter((c) => !c.answer && c.ownerId === userId);
  const completion = work.acquisition.expectedCompletion;
  const line = (count: number | false, one: string, many: string, rest: string, tab: string) =>
    count ? [{ key: `${tab}-${rest}-${acquisitionId}`.replaceAll(" ", "-"), text: `${count} ${count === 1 ? one : many} ${rest}`, href: `${href}?tab=${tab}` }] : [];
  return [
    ...(work.canEdit && work.roles ? [{ key: `key-roles-${acquisitionId}`, text: `${work.roles} key ${work.roles === 1 ? "role waits" : "roles wait"} for your review`, href }] : []),
    ...(work.canApproveRetention && work.offers ? [{ key: `retention-${acquisitionId}`, text: `${work.offers} retention ${work.offers === 1 ? "offer waits" : "offers wait"} for your approval`, href: `${href}?tab=retention` }] : []),
    ...line(work.canEdit && work.messagesToCheck, "message waits", "messages wait", "for your check", "messages"),
    ...line(work.canDescribeChange && work.messagesReturned, "message was", "messages were", "sent back to you", "messages"),
    ...line(work.messagesForMe, "message waits", "messages wait", "for your approval", "messages"),
    ...line(work.canEdit && work.changesToRate, "change waits", "changes wait", "for your rating", "changes"),
    ...line(work.canApproveRetention && work.changesToApprove, "change to the mandate waits", "changes to the mandate wait", "for your approval", "changes"),
    ...(work.canEdit ? work.checkIns.map((c) => ({ key: `check-in-${c.day}-${acquisitionId}`, text: `Record the Day ${c.day} staff check-in`, href: `${href}?tab=check-ins`, due: c.due })) : []),
    ...(mine.length
      ? [{ key: `checks-${acquisitionId}`, text: `Get answers to ${mine.length} employment ${mine.length === 1 ? "check" : "checks"}`, href: `${href}?tab=checks`, due: completion ? dayToDate(completion, Math.min(...mine.map((c) => c.dueDay))) : null }]
      : []),
  ];
}

/** The communication plan, change list and staff check-ins, for the last three tabs of the People page. */
export async function getChangePlan(actorId: string, acquisitionId: string) {
  const access = await requirePeopleAccess(actorId, acquisitionId);
  const completion = access.acquisition.expectedCompletion;
  const dateOf = (day: number) => (completion ? dayToDate(completion, day) : null);
  const byDay = [{ createdAt: "asc" as const }];
  const [messages, changes, checkIns, due] = await Promise.all([
    db.commsMessage.findMany({ where: { acquisitionId }, orderBy: [{ day: "asc" }, ...byDay] }),
    db.changeImpact.findMany({ where: { acquisitionId }, orderBy: [{ startDay: "asc" }, ...byDay] }),
    db.staffCheckIn.findMany({ where: { acquisitionId }, orderBy: { day: "asc" } }),
    openCheckIns(access.acquisition, new Date()),
  ]);
  const people = await db.user.findMany({ where: { id: { in: messages.flatMap((m) => [m.hrCheckedById, m.approvedById].filter((x) => x !== null)) } }, select: { id: true, name: true } });
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.name ?? null;
  const warnings = orderWarnings(messages);
  const typed = checkIns.map((c) => ({ ...c, totals: c.totals as CheckInTotals }));
  return {
    canShare: access.role !== "HR_LEAD",
    messages: messages.map((m) => ({
      ...m,
      date: dateOf(m.day),
      warning: warnings.get(m.id) ?? null,
      checkedBy: nameOf(m.hrCheckedById),
      approvedBy: nameOf(m.approvedById),
      canApprove: mayApproveMessage(m, access.role, actorId),
      canSendBack: m.status !== "DRAFT" && messageApprovers(m.day).includes(access.role),
    })),
    changes: changes.map((c) => ({ ...c, date: dateOf(c.startDay) })),
    busy: busyTeams(changes, completion),
    checkIns: typed,
    trend: checkInTrend(typed),
    checkInsDue: due,
  };
}

export type ChangePlan = Awaited<ReturnType<typeof getChangePlan>>;

/**
 * Approved People records for slide 15, or null for anyone who can't open the People page: the deck is open to the
 * whole deal team. Jobs only, never names or leaving dates.
 */
export async function getPeopleForDeck(userId: string, acquisitionId: string) {
  let access;
  try {
    access = await requirePeopleAccess(userId, acquisitionId);
  } catch (e) {
    if (e instanceof AccessDeniedError) return null;
    throw e;
  }
  const completion = access.acquisition.expectedCompletion;
  const [roles, messages] = await Promise.all([
    db.keyRole.findMany({ where: { acquisitionId, status: { in: ["PROPOSED", "APPROVED"] }, ...citationsVisibleTo(access.levels) }, orderBy: [{ critical: "desc" }, { title: "asc" }] }),
    db.commsMessage.findMany({ where: { acquisitionId }, orderBy: [{ day: "asc" }, { createdAt: "asc" }] }),
  ]);
  return {
    pending: roles.some((r) => r.status === "PROPOSED") || messages.some((m) => m.status !== "APPROVED"),
    gaps: roles.filter((r) => r.status === "APPROVED").map((r) => ({ title: r.title, workstream: r.workstream, critical: r.critical, gaps: slideGaps(r) })).filter((r) => r.gaps.length > 0),
    messages: messages.filter((m) => m.status === "APPROVED").map((m) => ({ title: m.title, audience: m.audience, senderRole: m.senderRole, day: m.day, date: completion ? dayToDate(completion, m.day) : null })),
  };
}

export type PeopleForDeck = NonNullable<Awaited<ReturnType<typeof getPeopleForDeck>>>;
