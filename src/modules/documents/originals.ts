import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess, requireAcquisitionAccessWithLevels } from "@/security/access";
import { readStoredFile } from "./storage";

/** Opening the original file, and the log of who opened which document (decision D-33). */
const VIEW = "document.viewed"; // the document's text, on its review page
const OPEN = "document.opened"; // the original file
const SAME_VISIT_MS = 60 * 60 * 1000;

async function log(actorId: string, acquisitionId: string, versionId: string, action: string, title: string) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType: "DocumentVersion", entityId: versionId, after: { title } } });
}

/**
 * The original file, for a person whose role and deal stage allow the document; null (shown as "not found") for
 * anyone else. It is logged before it is handed over, so nothing leaves without an entry.
 */
export async function openOriginal(actorId: string, acquisitionId: string, versionId: string) {
  const { levels } = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  const version = await db.documentVersion.findFirst({
    where: { id: versionId, acquisitionId, document: { confidentiality: { in: levels } } },
    include: { document: { select: { title: true } } },
  });
  if (!version) return null;
  const file = await readStoredFile(version.storagePath);
  await log(actorId, acquisitionId, versionId, OPEN, version.document.title);
  return { file, fileName: version.fileName, mimeType: version.mimeType };
}

/** Log that someone read a document's text. The page reloads after every approval, so one visit an hour is logged once. */
export async function logDocumentView(actorId: string, acquisitionId: string, version: { id: string; title: string }) {
  const recent = await db.auditEvent.findFirst({
    where: { acquisitionId, actorId, action: VIEW, entityId: version.id, createdAt: { gte: new Date(Date.now() - SAME_VISIT_MS) } },
    select: { id: true },
  });
  if (!recent) await log(actorId, acquisitionId, version.id, VIEW, version.title);
}

export const ACCESS_LOG_LIMIT = 500;

/** Who opened which document, newest first. For Integration Managers and Portfolio Directors only. */
export async function getAccessLog(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const events = await db.auditEvent.findMany({
    where: { acquisitionId, action: { in: [VIEW, OPEN] } },
    include: { actor: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: ACCESS_LOG_LIMIT,
  });
  return events.map((e) => ({
    id: e.id,
    at: e.createdAt,
    who: e.actor.name,
    title: (e.after as { title?: string } | null)?.title ?? "Unknown document",
    what: e.action === OPEN ? "Opened the original file" : "Read the text",
  }));
}
