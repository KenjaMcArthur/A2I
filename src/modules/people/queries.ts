import { db } from "@/lib/db";
import { PROMPT_VERSION } from "@/ai/prompts/propose-key-roles.v1";
import { workstreamName } from "@/modules/assessment/library";
import { isSpreadsheet } from "@/modules/documents/service";
import { dayToDate } from "@/modules/planning/dependencies";
import { AccessDeniedError, citationsVisibleTo, PEOPLE_ROLES } from "@/security/access";
import { requirePeopleAccess } from "./access";
import { handoverNote, roleGaps } from "./gaps";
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
  const [roles, offers, checks] = await Promise.all([
    db.keyRole.count({ where: { acquisitionId, status: "PROPOSED", ...visible } }),
    db.retentionPackage.count({ where: { acquisitionId, status: "PROPOSED", roles: { every: visible } } }),
    db.employmentCheck.findMany({ where: { acquisitionId }, select: { answer: true, ownerId: true, dueDay: true, owner: { select: { name: true } } } }),
  ]);
  return { ...access, roles, offers, checks };
}

/** My actions lines. The caller adds the deal's name. */
export async function getPeopleActions(userId: string, acquisitionId: string) {
  const work = await getPeopleWork(userId, acquisitionId);
  if (!work) return [];
  const href = `/acquisitions/${acquisitionId}/people`;
  const mine = work.checks.filter((c) => !c.answer && c.ownerId === userId);
  const completion = work.acquisition.expectedCompletion;
  return [
    ...(work.canEdit && work.roles ? [{ key: `key-roles-${acquisitionId}`, text: `${work.roles} key ${work.roles === 1 ? "role waits" : "roles wait"} for your review`, href }] : []),
    ...(work.canApproveRetention && work.offers ? [{ key: `retention-${acquisitionId}`, text: `${work.offers} retention ${work.offers === 1 ? "offer waits" : "offers wait"} for your approval`, href: `${href}?tab=retention` }] : []),
    ...(mine.length
      ? [{ key: `checks-${acquisitionId}`, text: `Get answers to ${mine.length} employment ${mine.length === 1 ? "check" : "checks"}`, href: `${href}?tab=checks`, due: completion ? dayToDate(completion, Math.min(...mine.map((c) => c.dueDay))) : null }]
      : []),
  ];
}
