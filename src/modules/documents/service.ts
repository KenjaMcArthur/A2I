import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess, requireAcquisitionAccessWithLevels, evidenceVisibleTo } from "@/security/access";
import { looksLikePdf, parsePdfPages } from "./parse";
import { looksLikeXlsx, parseSpreadsheetRows, XLSX_MIME } from "./spreadsheet";
import { DOCX_MIME, looksLikeDocx, parseWordSections } from "./word";
import { sha256, storeFile } from "./storage";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB

export class UploadRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadRejectedError";
  }
}

/**
 * Upload a document to an acquisition: check it, store it, split it into chunks, and record it.
 * PDFs are split into pages; Excel workbooks (.xlsx) into rows, each with its cell range.
 */
export async function uploadDocument(
  actorId: string,
  acquisitionId: string,
  input: { title: string; fileName: string; data: Uint8Array },
) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);

  const title = input.title.trim();
  if (title.length < 2) throw new UploadRejectedError("Enter a document title.");
  if (input.data.length === 0) throw new UploadRejectedError("The file is empty.");
  if (input.data.length > MAX_UPLOAD_BYTES) throw new UploadRejectedError("The file is larger than 20 MB.");
  const kind = looksLikePdf(input.data)
    ? "pdf"
    : looksLikeXlsx(input.data, input.fileName)
      ? "xlsx"
      : looksLikeDocx(input.data, input.fileName)
        ? "docx"
        : null;
  if (!kind) throw new UploadRejectedError("Only PDF, Word (.docx) and Excel (.xlsx) files can be uploaded.");

  const hash = sha256(input.data);
  const duplicate = await db.documentVersion.findUnique({
    where: { acquisitionId_sha256: { acquisitionId, sha256: hash } },
    include: { document: true },
  });
  if (duplicate) {
    throw new UploadRejectedError(`This file has already been uploaded as "${duplicate.document.title}".`);
  }

  const chunks = kind === "pdf" ? await readPdf(input.data) : kind === "xlsx" ? await readWorkbook(input.data) : await readWord(input.data);

  const stored = await storeFile(input.data, kind);

  return db.$transaction(async (tx) => {
    const document = await tx.document.create({ data: { acquisitionId, title } });
    const version = await tx.documentVersion.create({
      data: {
        documentId: document.id,
        acquisitionId,
        versionNumber: 1,
        fileName: input.fileName.slice(0, 200),
        mimeType: { pdf: "application/pdf", xlsx: XLSX_MIME, docx: DOCX_MIME }[kind],
        sizeBytes: input.data.length,
        sha256: stored.sha256,
        storagePath: stored.storagePath,
        parseStatus: "PARSED",
        pageCount: chunks.length,
        uploadedById: actorId,
      },
    });
    await tx.documentChunk.createMany({
      data: chunks.map((c, i) => ({ versionId: version.id, index: i + 1, locator: c.locator, text: c.text })),
    });
    await tx.auditEvent.create({
      data: {
        acquisitionId,
        actorId,
        action: "document.uploaded",
        entityType: "DocumentVersion",
        entityId: version.id,
        after: { title, fileName: version.fileName, sha256: version.sha256, chunks: chunks.length },
      },
    });
    return { document, version };
  });
}

async function readPdf(data: Uint8Array) {
  let pages: string[];
  try {
    pages = await parsePdfPages(data);
  } catch {
    throw new UploadRejectedError("The PDF could not be read. It may be damaged or password-protected.");
  }
  if (pages.every((p) => p.trim() === "")) {
    throw new UploadRejectedError("No text was found in this PDF. Scanned documents need OCR, which is not supported yet.");
  }
  return pages.map((text, i) => ({ locator: `Page ${i + 1}`, text }));
}

async function readWorkbook(data: Uint8Array) {
  let rows: Awaited<ReturnType<typeof parseSpreadsheetRows>>;
  try {
    rows = await parseSpreadsheetRows(data);
  } catch {
    throw new UploadRejectedError("The Excel file could not be read. It may be damaged or password-protected.");
  }
  if (rows.length === 0) throw new UploadRejectedError("The workbook is empty.");
  return rows.map((r) => ({ locator: r.locator, text: r.text }));
}

async function readWord(data: Uint8Array) {
  let sections: Awaited<ReturnType<typeof parseWordSections>>;
  try {
    sections = await parseWordSections(data);
  } catch {
    throw new UploadRejectedError("The Word file could not be read. It may be damaged or password-protected.");
  }
  if (sections.length === 0) throw new UploadRejectedError("No text was found in this Word document.");
  return sections;
}

/** What one chunk of this document is called on screen: a page, a row or a section. */
export function chunkNoun(version: { mimeType: string }) {
  return version.mimeType === XLSX_MIME ? "rows" : version.mimeType === DOCX_MIME ? "sections" : "pages";
}

export function isSpreadsheet(version: { mimeType: string }) {
  return version.mimeType === XLSX_MIME;
}

/** Documents in an acquisition with their latest version and extraction status. */
export async function listDocuments(actorId: string, acquisitionId: string) {
  const { levels } = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  return db.document.findMany({
    // Documents above this person's level (role and deal stage, FR-27) are left out, as if they didn't exist.
    where: { acquisitionId, confidentiality: { in: levels } },
    orderBy: { createdAt: "desc" },
    include: {
      versions: {
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: {
          runs: { orderBy: { startedAt: "desc" }, take: 1 },
          _count: { select: { chunks: true } },
        },
      },
    },
  });
}

export type ReviewCount = { toReview: number; total: number };

/**
 * For each document version: how many of its facts still wait for a person (PROPOSED) and how many there are in all.
 * A fact belongs to a version when its evidence quotes that version, as on the review screen; superseded facts
 * (replaced by a later extraction) are left out there too.
 */
export async function getReviewCounts(actorId: string, acquisitionId: string): Promise<Map<string, ReviewCount>> {
  const { levels } = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  const facts = await db.fact.findMany({
    where: { acquisitionId, status: { not: "SUPERSEDED" }, ...evidenceVisibleTo(levels) },
    select: { status: true, evidence: { select: { chunk: { select: { versionId: true } } } } },
  });
  const counts = new Map<string, ReviewCount>();
  for (const fact of facts) {
    for (const versionId of new Set(fact.evidence.map((e) => e.chunk.versionId))) {
      const count = counts.get(versionId) ?? { toReview: 0, total: 0 };
      count.total += 1;
      if (fact.status === "PROPOSED") count.toReview += 1;
      counts.set(versionId, count);
    }
  }
  return counts;
}

/** One document version with its pages, checked against the acquisition the user is looking at. */
export async function getVersionForReview(actorId: string, acquisitionId: string, versionId: string) {
  const { levels } = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  return db.documentVersion.findFirst({
    where: { id: versionId, acquisitionId, document: { confidentiality: { in: levels } } },
    include: {
      document: true,
      chunks: { orderBy: { index: "asc" } },
      runs: { orderBy: { startedAt: "desc" } },
    },
  });
}
