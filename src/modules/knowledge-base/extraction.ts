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
} from "@/ai/prompts/extract-company-profile.v2";
import { CATALOGUE_VERSION, getField } from "@/modules/profile-fields/catalogue";
import { isSpreadsheet } from "@/modules/documents/service";
import { textFingerprint } from "@/modules/documents/storage";
import { quoteAppearsIn } from "./quote";
import { compareEbitda, isFinancialStatements, readFinancialStatements, STATEMENTS_VERSION } from "./financial-statements";
import { readFinancialTemplate, TEMPLATE_VERSION } from "./financial-template";
import type { ProposedFact } from "./workbook";

export class ExtractionNotFoundError extends Error {}

type Outcome = {
  facts: ProposedFact[];
  notes: { topic: string; note: string; page: number | null }[];
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  dropped: number;
};

/**
 * Turn one document version into PROPOSED facts. Nothing is approved here, ever.
 *
 * - PDFs: the AI provider reads the pages and proposes facts with a page and an exact quote.
 * - Excel workbooks in a known layout (the A2IK financial template, or a balance sheet and cash flow):
 *   ordinary code reads the cells (no AI), and the financial engine calculates ratios.
 *
 * Either way, every fact is then checked by code: known field? quote really in the cited chunk?
 * Facts with an unknown field or page are dropped (and counted). Facts whose quote can't be found are
 * kept but flagged, and the review screen won't let them be approved.
 * Running it again on the same document replaces the earlier unreviewed proposals (marked SUPERSEDED).
 */
export async function runExtraction(actorId: string, acquisitionId: string, versionId: string, provider?: LlmProvider) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const version = await db.documentVersion.findFirst({
    where: { id: versionId, acquisitionId },
    include: { chunks: { orderBy: { index: "asc" } } },
  });
  if (!version) throw new ExtractionNotFoundError("Document not found.");

  const spreadsheet = isSpreadsheet(version);
  const statements = spreadsheet && isFinancialStatements(version.chunks);
  const ai = spreadsheet ? null : (provider ?? getProvider());
  const run = await db.extractionRun.create({
    data: {
      acquisitionId,
      versionId,
      provider: ai ? ai.name : "spreadsheet-template",
      model: ai ? ai.model : "none (read by code)",
      promptVersion: ai ? PROMPT_VERSION : statements ? STATEMENTS_VERSION : TEMPLATE_VERSION,
      catalogueVersion: CATALOGUE_VERSION,
      startedById: actorId,
    },
  });

  try {
    let outcome: Outcome;
    if (ai) {
      const result = await ai.generateStructured({
        system: SYSTEM_PROMPT,
        user: buildUserPrompt(version.chunks.map((c) => ({ page: c.index, text: c.text }))),
        schema: extractionOutputSchema,
        fixtureKey: `extraction/${textFingerprint(version.chunks.map((c) => c.text))}`,
      });
      const chunksByPage = new Map(version.chunks.map((c) => [c.index, c]));
      let dropped = 0;
      const facts: ProposedFact[] = [];
      for (const f of result.data.facts) {
        const chunk = chunksByPage.get(f.page);
        if (!chunk || f.quote.trim() === "") {
          dropped++;
          continue;
        }
        facts.push({ ...f, evidence: [{ chunkId: chunk.id, quote: f.quote }] });
      }
      outcome = {
        facts,
        notes: result.data.gapsNoticed,
        model: result.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        dropped,
      };
    } else {
      const result = statements ? readFinancialStatements(version.chunks) : readFinancialTemplate(version.chunks);
      if (statements) {
        const reported = await db.fact.findMany({ where: { acquisitionId, fieldKey: "ebitda", status: { in: ["PROPOSED", "APPROVED"] }, valueNumber: { not: null } }, select: { period: true, valueNumber: true } });
        result.checks.push(...compareEbitda(result.facts, reported.map((r) => ({ period: r.period, value: Number(r.valueNumber) }))));
      }
      outcome = { facts: result.facts, notes: result.checks, model: "none (read by code)", inputTokens: null, outputTokens: null, dropped: 0 };
    }

    const chunkText = new Map(version.chunks.map((c) => [c.id, c.text]));
    let dropped = outcome.dropped;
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

      for (const f of outcome.facts) {
        const field = getField(f.fieldKey);
        if (!field || f.evidence.length === 0) {
          dropped++;
          continue;
        }
        const evidence = f.evidence.map((e) => ({
          chunkId: e.chunkId,
          quote: e.quote.slice(0, 1000),
          quoteVerified: quoteAppearsIn(e.quote, chunkText.get(e.chunkId) ?? ""),
        }));
        if (!evidence.every((e) => e.quoteVerified)) unverified++;
        const numeric = field.type === "text" ? null : f.valueNumber;
        await tx.fact.create({
          data: {
            acquisitionId,
            fieldKey: field.key,
            valueText: f.valueText.slice(0, 500),
            valueNumber: numeric === null || numeric === undefined ? null : new Prisma.Decimal(numeric),
            unit: f.unit,
            period: f.period || null,
            sourceType: f.sourceType,
            confidence: f.confidence,
            status: "PROPOSED",
            extractionRunId: run.id,
            calculation: f.calculation ?? Prisma.JsonNull,
            evidence: { create: evidence },
          },
        });
        created++;
      }

      const cost = outcome.inputTokens === null ? null : estimateCostUsd(outcome.model, outcome.inputTokens, outcome.outputTokens ?? 0);
      await tx.extractionRun.update({
        where: { id: run.id },
        data: {
          status: "SUCCEEDED",
          model: outcome.model,
          inputTokens: outcome.inputTokens,
          outputTokens: outcome.outputTokens,
          estimatedCostUsd: cost === null ? null : new Prisma.Decimal(cost.toFixed(4)),
          aiNotedGaps: outcome.notes,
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
          after: { created, unverified, dropped, replacedProposals, model: outcome.model, method: run.promptVersion },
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
