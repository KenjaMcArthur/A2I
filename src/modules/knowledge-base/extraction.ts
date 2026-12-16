import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { getProvider, type LlmProvider } from "@/ai";
import { estimateCostUsd } from "@/ai/pricing";
import {
  PROMPT_VERSION,
  SYSTEM_PROMPT,
  buildUserPrompt,
  extractionOutputSchema,
} from "@/ai/prompts/extract-company-profile.v1";
import { CATALOGUE_VERSION, getField } from "@/modules/profile-fields/catalogue";
import { quoteAppearsIn } from "./quote";

export class ExtractionNotFoundError extends Error {}

/**
 * Run AI extraction on one document version.
 *
 * 1. Send the page texts and the field catalogue to the AI provider.
 * 2. Check every proposed fact with ordinary code: known field? real page? quote really on that page?
 * 3. Save survivors as PROPOSED facts with their evidence. Nothing is approved here, ever.
 *
 * Facts with an unknown field or page are dropped (and counted). Facts whose quote can't be found are
 * kept but flagged, and the review screen won't let them be approved without a human edit.
 * Running it again on the same document replaces the earlier unreviewed proposals (marked SUPERSEDED).
 */
export async function runExtraction(actorId: string, acquisitionId: string, versionId: string, provider?: LlmProvider) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const version = await db.documentVersion.findFirst({
    where: { id: versionId, acquisitionId },
    include: { chunks: { orderBy: { index: "asc" } } },
  });
  if (!version) throw new ExtractionNotFoundError("Document not found.");

  const ai = provider ?? getProvider();
  const run = await db.extractionRun.create({
    data: {
      acquisitionId,
      versionId,
      provider: ai.name,
      model: ai.model,
      promptVersion: PROMPT_VERSION,
      catalogueVersion: CATALOGUE_VERSION,
      startedById: actorId,
    },
  });

  try {
    const result = await ai.generateStructured({
      system: SYSTEM_PROMPT,
      user: buildUserPrompt(version.chunks.map((c) => ({ page: c.index, text: c.text }))),
      schema: extractionOutputSchema,
      fixtureKey: `extraction/${version.sha256}`,
    });

    const chunksByPage = new Map(version.chunks.map((c) => [c.index, c]));
    let dropped = 0;
    let created = 0;
    let unverified = 0;
    let replacedProposals = 0;

    await db.$transaction(async (tx) => {
      // Re-running extraction replaces earlier proposals that nobody has reviewed yet.
      // Approved and rejected facts are human decisions and are never touched here.
      const replaced = await tx.fact.updateMany({
        where: { acquisitionId, status: "PROPOSED", extractionRun: { versionId }, NOT: { extractionRunId: run.id } },
        data: { status: "SUPERSEDED" },
      });
      replacedProposals = replaced.count;

      for (const f of result.data.facts) {
        const field = getField(f.fieldKey);
        const chunk = chunksByPage.get(f.page);
        if (!field || !chunk || f.quote.trim() === "") {
          dropped++;
          continue;
        }
        const verified = quoteAppearsIn(f.quote, chunk.text);
        if (!verified) unverified++;
        const numeric = field.type === "text" ? null : f.valueNumber;
        await tx.fact.create({
          data: {
            acquisitionId,
            fieldKey: field.key,
            valueText: f.valueText.slice(0, 500),
            valueNumber: numeric === null || numeric === undefined ? null : new Prisma.Decimal(numeric),
            unit: f.unit,
            period: field.periodic ? f.period : f.period || null,
            sourceType: f.sourceType,
            confidence: f.confidence,
            status: "PROPOSED",
            extractionRunId: run.id,
            evidence: { create: { chunkId: chunk.id, quote: f.quote.slice(0, 1000), quoteVerified: verified } },
          },
        });
        created++;
      }

      const cost = estimateCostUsd(result.model, result.inputTokens, result.outputTokens);
      await tx.extractionRun.update({
        where: { id: run.id },
        data: {
          status: "SUCCEEDED",
          model: result.model,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          estimatedCostUsd: cost === null ? null : new Prisma.Decimal(cost.toFixed(4)),
          aiNotedGaps: result.data.gapsNoticed,
          finishedAt: new Date(),
        },
      });
      await tx.auditEvent.create({
        data: {
          acquisitionId,
          actorId,
          action: "extraction.completed",
          entityType: "ExtractionRun",
          entityId: run.id,
          after: { created, unverified, dropped, replacedProposals, model: result.model, promptVersion: PROMPT_VERSION },
        },
      });
    });

    return { runId: run.id, created, unverified, dropped, replacedProposals };
  } catch (error) {
    await db.extractionRun.update({
      where: { id: run.id },
      data: { status: "FAILED", error: error instanceof Error ? error.message : "Unknown error", finishedAt: new Date() },
    });
    throw error;
  }
}
