import { db } from "@/lib/db";
import { controlledRecordsVisibleTo, EDITOR_ROLES, requireAcquisitionAccess, requireAcquisitionAccessWithLevels } from "@/security/access";
import { getProvider, type LlmProvider } from "@/ai";
import { estimateCostUsd } from "@/ai/pricing";
import { Prisma } from "@/generated/prisma/client";
import { PROMPT_VERSION, SYSTEM_PROMPT, buildUserPrompt, obligationsOutputSchema } from "@/ai/prompts/propose-obligations.v1";
import { isWorkstream } from "@/modules/assessment/library";
import { isSpreadsheet } from "@/modules/documents/service";
import { textFingerprint } from "@/modules/documents/storage";
import { quoteAppearsIn } from "@/modules/knowledge-base/quote";
import { PlanningError } from "./errors";
import { RULES_VERSION } from "./library";

/**
 * Contractual obligations (FR-20). The AI proposes obligations from a transaction document, each with exact quotes
 * that code checks; a person validates or rejects each one. Validation is a business check by the team, not legal
 * advice: A2IK never gives a binding legal interpretation. Validated, mandatory obligations become plan activities.
 */
async function audit(acquisitionId: string, actorId: string, action: string, entityType: string, entityId: string, before?: object, after?: object) {
  await db.auditEvent.create({ data: { acquisitionId, actorId, action, entityType, entityId, before, after } });
}

/** Documents that can be read for obligations (Word or PDF, parsed). */
export async function obligationSourceDocuments(actorId: string, acquisitionId: string) {
  await requireAcquisitionAccess(actorId, acquisitionId);
  const versions = await db.documentVersion.findMany({
    where: { acquisitionId, parseStatus: "PARSED" },
    include: { document: { select: { title: true } }, runs: { where: { promptVersion: PROMPT_VERSION, status: "SUCCEEDED" }, select: { id: true } } },
    orderBy: { createdAt: "asc" },
  });
  return versions.filter((v) => !isSpreadsheet(v)).map((v) => ({ versionId: v.id, title: v.document.title, alreadyRead: v.runs.length > 0 }));
}

export async function proposeObligations(actorId: string, acquisitionId: string, versionId: string, provider?: LlmProvider) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const version = await db.documentVersion.findFirst({
    where: { id: versionId, acquisitionId, parseStatus: "PARSED" },
    include: { chunks: { orderBy: { index: "asc" } } },
  });
  if (!version || isSpreadsheet(version)) throw new PlanningError("Choose a Word or PDF document.");

  const ai = provider ?? getProvider();
  const run = await db.extractionRun.create({
    data: { acquisitionId, versionId, provider: ai.name, model: ai.model, promptVersion: PROMPT_VERSION, catalogueVersion: RULES_VERSION, startedById: actorId },
  });
  try {
    const result = await ai.generateStructured({
      system: SYSTEM_PROMPT,
      user: buildUserPrompt(version.chunks.map((c) => ({ section: c.index, locator: c.locator, text: c.text }))),
      schema: obligationsOutputSchema,
      fixtureKey: `obligations/${textFingerprint(version.chunks.map((c) => c.text))}`,
      maxTokens: 8000,
    });
    const chunks = new Map(version.chunks.map((c) => [c.index, c]));
    const counts = { obligations: 0, dropped: 0, unverified: 0 };

    await db.$transaction(async (tx) => {
      // Earlier unreviewed proposals from this document are replaced; validated or rejected ones are left alone.
      await tx.obligation.updateMany({
        where: { acquisitionId, status: "PROPOSED", run: { versionId, promptVersion: PROMPT_VERSION }, NOT: { runId: run.id } },
        data: { status: "SUPERSEDED" },
      });
      for (const o of result.data.obligations) {
        const citations = o.evidence.map((e) => {
          const chunk = chunks.get(e.section);
          return chunk && e.quote.trim() ? { chunkId: chunk.id, quote: e.quote.slice(0, 1000), quoteVerified: quoteAppearsIn(e.quote, chunk.text) } : null;
        });
        if (citations.some((c) => c === null) || !isWorkstream(o.workstream)) {
          counts.dropped++;
          continue;
        }
        const valid = citations as { chunkId: string; quote: string; quoteVerified: boolean }[];
        if (!valid.every((c) => c.quoteVerified)) counts.unverified++;
        await tx.obligation.create({
          data: {
            acquisitionId,
            runId: run.id,
            kind: o.kind,
            title: o.title.slice(0, 200),
            detail: o.detail.slice(0, 2000),
            workstream: o.workstream,
            discretionary: o.discretionary,
            deadlineText: o.deadlineText.slice(0, 200),
            dueDay: o.dueDay === null ? null : Math.max(-365, Math.min(3650, o.dueDay)),
            ownerRole: o.ownerRole?.slice(0, 100) ?? null,
            citations: { create: valid },
          },
        });
        counts.obligations++;
      }
      const cost = result.inputTokens ? estimateCostUsd(result.model, result.inputTokens, result.outputTokens) : null;
      await tx.extractionRun.update({
        where: { id: run.id },
        data: {
          status: "SUCCEEDED",
          model: result.model,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          estimatedCostUsd: cost === null ? null : new Prisma.Decimal(cost.toFixed(4)),
          finishedAt: new Date(),
        },
      });
      await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "obligations.proposed", entityType: "DocumentVersion", entityId: versionId, after: { runId: run.id, ...counts } } });
    });
    return counts;
  } catch (e) {
    await db.extractionRun.update({
      where: { id: run.id },
      data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown error", finishedAt: new Date() },
    });
    throw e;
  }
}

export type ObligationEdits = { dueDay: number | null; ownerRole: string | null; note: string };

/**
 * Validate an obligation: the person confirms it is real and correctly described, and may correct its deadline
 * (days from completion) and owner. Quotes must have been found in the source (product rule 2).
 */
export async function validateObligation(actorId: string, acquisitionId: string, id: string, edits?: Partial<ObligationEdits>) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const o = await db.obligation.findFirst({ where: { id, acquisitionId }, include: { citations: true } });
  if (!o) throw new PlanningError("Obligation not found.");
  if (o.status !== "PROPOSED") throw new PlanningError("This obligation has already been reviewed.");
  if (o.citations.length === 0 || !o.citations.every((c) => c.quoteVerified)) {
    throw new PlanningError("A quote for this obligation could not be found in its source, so it can't be validated. Reject it instead.");
  }
  const dueDay = edits?.dueDay === undefined ? o.dueDay : edits.dueDay;
  if (dueDay !== null && (!Number.isInteger(dueDay) || dueDay < -365 || dueDay > 3650)) throw new PlanningError("The deadline must be a whole number of days from completion.");
  const ownerRole = edits?.ownerRole === undefined ? o.ownerRole : edits.ownerRole?.trim() || null;
  const changed = dueDay !== o.dueDay || ownerRole !== o.ownerRole;
  if (changed && !edits?.note?.trim()) throw new PlanningError("Say why you changed the deadline or owner.");
  await db.obligation.update({
    where: { id },
    data: { status: "APPROVED", dueDay, ownerRole, validationNote: edits?.note?.trim() || null, reviewedById: actorId, reviewedAt: new Date() },
  });
  await audit(acquisitionId, actorId, "obligation.validated", "Obligation", id, changed ? { dueDay: o.dueDay, ownerRole: o.ownerRole } : undefined, changed ? { dueDay, ownerRole, note: edits?.note } : undefined);
}

export async function rejectObligation(actorId: string, acquisitionId: string, id: string, reason: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (!reason.trim()) throw new PlanningError("Give a reason for rejecting.");
  const o = await db.obligation.findFirst({ where: { id, acquisitionId } });
  if (!o) throw new PlanningError("Obligation not found.");
  if (o.status !== "PROPOSED") throw new PlanningError("This obligation has already been reviewed.");
  await db.obligation.update({ where: { id }, data: { status: "REJECTED", reviewedById: actorId, reviewedAt: new Date() } });
  await audit(acquisitionId, actorId, "obligation.rejected", "Obligation", id, undefined, { reason: reason.slice(0, 1000) });
}

const citationInclude = {
  citations: { include: { chunk: { select: { locator: true, versionId: true, version: { select: { document: { select: { title: true } } } } } } } },
} as const;

export async function getObligations(actorId: string, acquisitionId: string) {
  const { levels } = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  const [rows, activities] = await Promise.all([
    db.obligation.findMany({ where: { acquisitionId, status: { not: "SUPERSEDED" }, ...controlledRecordsVisibleTo(levels) }, include: citationInclude, orderBy: [{ kind: "asc" }, { dueDay: "asc" }, { createdAt: "asc" }] }),
    db.activity.findMany({ where: { acquisitionId, sourceType: "OBLIGATION", removed: false }, select: { sourceId: true, ref: true } }),
  ]);
  const refOf = new Map(activities.map((a) => [a.sourceId, a.ref]));
  return rows.map((o) => ({
    ...o,
    activityRef: refOf.get(o.id) ?? null,
    citations: o.citations.map((c) => ({ quote: c.quote, quoteVerified: c.quoteVerified, locator: c.chunk.locator, versionId: c.chunk.versionId, documentTitle: c.chunk.version.document.title })),
  }));
}

export type ObligationView = Awaited<ReturnType<typeof getObligations>>[number];
