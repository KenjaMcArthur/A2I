import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { requireDeletable } from "@/modules/acquisitions/retention";
import { MIN_ROLES } from "@/modules/people/retention";
import { deleteStoredFile } from "./storage";

/**
 * Deleting one document (decision D-33). Every record needs evidence (product rule 2), so a record that rests only
 * on this document goes with it. A record that also cites another document stays and loses only this citation.
 * A calculated figure needs all its inputs, so it goes if any of its evidence is here.
 */
export class DocumentDeleteError extends Error {}

type Row = { id: string; title: string; approved: boolean };
export type DeletionGroup = { label: string; rows: Row[] };

type Tx = Prisma.TransactionClient;

/** Everything resting on the document, grouped as the warning page shows it. */
async function restingOn(tx: Tx, acquisitionId: string, documentId: string) {
  const here = { chunk: { version: { documentId } } };
  const cited = { where: { acquisitionId, citations: { some: here, every: here } }, select: { id: true, title: true, status: true } } as const;
  const [facts, thesis, findings, risks, maturity, obligations, items, keyRoles, offers] = await Promise.all([
    tx.fact.findMany({ where: { acquisitionId, evidence: { some: here } }, select: { id: true, fieldKey: true, valueText: true, period: true, status: true, calculation: true, evidence: { select: { chunk: { select: { version: { select: { documentId: true } } } } } } } }),
    tx.thesisItem.findMany(cited),
    tx.finding.findMany(cited),
    tx.risk.findMany(cited),
    tx.maturityAssessment.findMany({ where: cited.where, select: { id: true, workstream: true, status: true } }),
    tx.obligation.findMany(cited),
    tx.financialItem.findMany(cited),
    tx.keyRole.findMany(cited),
    tx.retentionPackage.findMany({ where: { acquisitionId }, select: { id: true, title: true, status: true, roles: { select: { id: true } } } }),
  ]);
  const row = (r: { id: string; title: string; status: string }): Row => ({ id: r.id, title: r.title, approved: r.status === "APPROVED" });
  const goneRoles = new Set(keyRoles.map((k) => k.id));
  return {
    facts: facts
      .filter((f) => f.calculation !== null || f.evidence.every((e) => e.chunk.version.documentId === documentId))
      .map((f) => row({ id: f.id, title: `${f.fieldKey.replace(/_/g, " ")}: ${f.valueText}${f.period ? ` (${f.period})` : ""}`, status: f.status })),
    thesis: thesis.map(row),
    findings: findings.map(row),
    risks: risks.map(row),
    maturity: maturity.map((m) => row({ id: m.id, title: `Maturity of ${m.workstream}`, status: m.status })),
    obligations: obligations.map(row),
    items: items.map(row),
    keyRoles: keyRoles.map(row),
    // One total for a single role would show one person's pay (D-34), so an offer left with fewer than two roles goes too.
    offers: offers.filter((o) => o.roles.some((x) => goneRoles.has(x.id)) && o.roles.filter((x) => !goneRoles.has(x.id)).length < MIN_ROLES).map(row),
  };
}

const LABELS = { facts: "Facts", thesis: "Thesis items", findings: "Findings", risks: "Risks", maturity: "Maturity ratings", obligations: "Obligations", items: "Adjustments and debt-like items", keyRoles: "Key roles", offers: "Retention offers" } as const;

/** What the warning page shows before a document is deleted. */
export async function getDocumentDeletion(actorId: string, acquisitionId: string, versionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const version = await db.documentVersion.findFirst({ where: { id: versionId, acquisitionId }, include: { document: true } });
  if (!version) return null;
  const resting = await restingOn(db, acquisitionId, version.documentId);
  const groups: DeletionGroup[] = (Object.keys(LABELS) as (keyof typeof LABELS)[]).map((k) => ({ label: LABELS[k], rows: resting[k] })).filter((g) => g.rows.length > 0);
  return { title: version.document.title, fileName: version.fileName, groups };
}

/** Delete a document, its file and what rests on it alone. The person confirms by typing the document's title. */
export async function deleteDocument(actorId: string, acquisitionId: string, versionId: string, typedTitle: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const version = await db.documentVersion.findFirst({ where: { id: versionId, acquisitionId }, include: { document: { include: { versions: true } } } });
  if (!version) throw new DocumentDeleteError("This document no longer exists.");
  const { document } = version;
  if (typedTitle.trim() !== document.title.trim()) throw new DocumentDeleteError("The title you typed doesn't match, so nothing was deleted.");

  await db.$transaction(
    async (tx) => {
      await requireDeletable(tx, acquisitionId);
      const resting = await restingOn(tx, acquisitionId, document.id);
      const ids = (k: keyof typeof resting) => resting[k].map((r) => r.id);
      const all = Object.values(resting).flat();
      const gone = all.map((r) => r.id);

      // An accepted due diligence answer whose supporting facts all disappear needs checking again.
      const unsupported = await tx.ddQuestion.findMany({
        where: { acquisitionId, status: "ACCEPTED", supportingFacts: { some: { id: { in: ids("facts") } }, every: { id: { in: ids("facts") } } } },
        select: { id: true },
      });
      await tx.ddQuestion.updateMany({ where: { id: { in: unsupported.map((q) => q.id) } }, data: { status: "ANSWERED", acceptedById: null, acceptedAt: null } });

      // Plan activities stay, marked as in a plan refresh: "the record behind this no longer applies".
      await tx.activity.updateMany({ where: { acquisitionId, sourceId: { in: gone } }, data: { sourceNoLongerApplies: true } });

      // Comments, review requests and notifications point at records by id, so the database can't remove them itself.
      await tx.comment.deleteMany({ where: { acquisitionId, entityId: { in: gone } } });
      await tx.reviewRequest.deleteMany({ where: { acquisitionId, entityId: { in: gone } } });
      const links = await tx.notification.findMany({ where: { acquisitionId }, select: { id: true, href: true } });
      const goneIds = new Set(gone);
      await tx.notification.deleteMany({ where: { id: { in: links.filter((n) => goneIds.has(n.href.split("/").at(-1) ?? "")).map((n) => n.id) } } });

      await tx.fact.deleteMany({ where: { id: { in: ids("facts") } } });
      await tx.thesisItem.deleteMany({ where: { id: { in: ids("thesis") } } });
      await tx.risk.deleteMany({ where: { id: { in: ids("risks") } } });
      await tx.finding.deleteMany({ where: { id: { in: ids("findings") } } });
      await tx.maturityAssessment.deleteMany({ where: { id: { in: ids("maturity") } } });
      await tx.obligation.deleteMany({ where: { id: { in: ids("obligations") } } });
      await tx.financialItem.deleteMany({ where: { id: { in: ids("items") } } });
      await tx.retentionPackage.deleteMany({ where: { id: { in: ids("offers") } } });
      await tx.keyRole.deleteMany({ where: { id: { in: ids("keyRoles") } } });
      await tx.document.delete({ where: { id: document.id } });

      await tx.auditEvent.create({
        data: {
          acquisitionId,
          actorId,
          action: "document.deleted",
          entityType: "DocumentVersion",
          entityId: versionId,
          before: {
            title: document.title,
            fileName: version.fileName,
            sha256: version.sha256,
            approvedRecordsDeleted: all.filter((r) => r.approved).length,
            recordsDeleted: Object.fromEntries(Object.entries(resting).map(([k, rows]) => [k, rows.length])),
            answersReopened: unsupported.length,
          },
        },
      });
    },
    { timeout: 30_000 }, // a financial pack can hold hundreds of facts
  );

  // The files go last, so a failure here can only leave an unused encrypted file, never a broken record.
  for (const v of document.versions) {
    if ((await db.documentVersion.count({ where: { storagePath: v.storagePath } })) === 0) await deleteStoredFile(v.storagePath);
  }
}
