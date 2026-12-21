import { db } from "@/lib/db";
import { EDITOR_ROLES, requireAcquisitionAccess } from "@/security/access";
import { getProvider, type LlmProvider } from "@/ai";
import { estimateCostUsd } from "@/ai/pricing";
import { Prisma } from "@/generated/prisma/client";
import { PROMPT_VERSION, SYSTEM_PROMPT, assessmentOutputSchema, buildUserPrompt } from "@/ai/prompts/propose-assessment.v1";
import { isSpreadsheet } from "@/modules/documents/service";
import { textFingerprint } from "@/modules/documents/storage";
import { quoteAppearsIn } from "@/modules/knowledge-base/quote";
import { ASSESSMENT_VERSION, isWorkstream } from "./library";

export class ProposalNotFoundError extends Error {}

type Chunk = { id: string; index: number; text: string };
type EvidenceIn = { section: number; quote: string }[];

/**
 * Turn the quotes the AI gave into citations, checked by code against the stored section text.
 * Returns null if any quote points at a section that doesn't exist (the record is then dropped);
 * quotes that can't be found are kept but marked unverified, and such records can't be approved.
 */
function toCitations(evidence: EvidenceIn, chunks: Map<number, Chunk>) {
  const out: { chunkId: string; quote: string; quoteVerified: boolean }[] = [];
  for (const e of evidence) {
    const chunk = chunks.get(e.section);
    if (!chunk || e.quote.trim() === "") return null;
    out.push({ chunkId: chunk.id, quote: e.quote.slice(0, 1000), quoteVerified: quoteAppearsIn(e.quote, chunk.text) });
  }
  return out.length > 0 ? out : null;
}

/**
 * Propose assessment records (thesis items, findings, risks, maturity) from one document. Milestone 3.
 *
 * Nothing is approved here. Every record starts PROPOSED and carries code-checked quotes. Running it again
 * on the same document replaces the earlier proposals nobody has reviewed yet (marked SUPERSEDED);
 * approved and rejected records are human decisions and are never touched.
 * The run is recorded as an ExtractionRun with the prompt version, model, tokens and cost.
 */
export async function proposeAssessment(actorId: string, acquisitionId: string, versionId: string, provider?: LlmProvider) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const version = await db.documentVersion.findFirst({
    where: { id: versionId, acquisitionId, parseStatus: "PARSED" },
    include: { chunks: { orderBy: { index: "asc" } } },
  });
  if (!version || isSpreadsheet(version)) throw new ProposalNotFoundError("Document not found, or it is a spreadsheet (spreadsheets are read by code).");

  const ai = provider ?? getProvider();
  const run = await db.extractionRun.create({
    data: {
      acquisitionId,
      versionId,
      provider: ai.name,
      model: ai.model,
      promptVersion: PROMPT_VERSION,
      catalogueVersion: ASSESSMENT_VERSION,
      startedById: actorId,
    },
  });

  try {
    const result = await ai.generateStructured({
      system: SYSTEM_PROMPT,
      user: buildUserPrompt(version.chunks.map((c) => ({ section: c.index, locator: c.locator, text: c.text }))),
      schema: assessmentOutputSchema,
      fixtureKey: `assessment/${textFingerprint(version.chunks.map((c) => c.text))}`,
      maxTokens: 16000,
    });
    const chunks = new Map(version.chunks.map((c) => [c.index, c]));
    const counts = { thesisItems: 0, findings: 0, risks: 0, maturity: 0, dropped: 0, unverified: 0 };
    const note = (citations: { quoteVerified: boolean }[]) => {
      if (!citations.every((c) => c.quoteVerified)) counts.unverified++;
    };

    await db.$transaction(async (tx) => {
      const previous = { status: "PROPOSED" as const, acquisitionId, run: { versionId, promptVersion: PROMPT_VERSION }, NOT: { runId: run.id } };
      await tx.thesisItem.updateMany({ where: previous, data: { status: "SUPERSEDED" } });
      await tx.risk.updateMany({ where: previous, data: { status: "SUPERSEDED" } });
      await tx.finding.updateMany({ where: previous, data: { status: "SUPERSEDED" } });
      await tx.maturityAssessment.updateMany({ where: previous, data: { status: "SUPERSEDED" } });

      for (const t of result.data.thesisItems) {
        const citations = toCitations(t.evidence, chunks);
        if (!citations) {
          counts.dropped++;
          continue;
        }
        note(citations);
        await tx.thesisItem.create({
          data: {
            acquisitionId,
            runId: run.id,
            kind: t.kind,
            title: t.title.slice(0, 200),
            detail: t.detail.slice(0, 2000),
            successMeasure: t.kind === "OBJECTIVE" ? (t.successMeasure?.slice(0, 500) ?? null) : null,
            citations: { create: citations },
          },
        });
        counts.thesisItems++;
      }

      const findingIds = new Map<string, string>();
      for (const f of result.data.findings) {
        const citations = toCitations(f.evidence, chunks);
        if (!citations || !isWorkstream(f.workstream)) {
          counts.dropped++;
          continue;
        }
        note(citations);
        const row = await tx.finding.create({
          data: {
            acquisitionId,
            runId: run.id,
            workstream: f.workstream,
            kind: f.kind,
            title: f.title.slice(0, 200),
            detail: f.detail.slice(0, 2000),
            citations: { create: citations },
          },
        });
        findingIds.set(f.ref, row.id);
        counts.findings++;
      }

      for (const r of result.data.risks) {
        const citations = toCitations(r.evidence, chunks);
        const anyImpact = Object.values(r.impacts).some((v) => v !== null);
        if (!citations || !isWorkstream(r.workstream) || !anyImpact) {
          counts.dropped++;
          continue;
        }
        note(citations);
        await tx.risk.create({
          data: {
            acquisitionId,
            runId: run.id,
            workstream: r.workstream,
            title: r.title.slice(0, 200),
            description: r.description.slice(0, 2000),
            consequence: r.consequence.slice(0, 2000),
            impactFinancial: r.impacts.financial,
            impactOperational: r.impacts.operational,
            impactLegal: r.impacts.legal,
            impactTechnology: r.impacts.technology,
            impactReputation: r.impacts.reputation,
            impactPeople: r.impacts.people,
            impactStrategic: r.impacts.strategic,
            likelihood: r.likelihood,
            urgency: r.urgency,
            confidence: r.confidence,
            mitigation: r.mitigation.slice(0, 2000),
            ownerRole: r.ownerRole?.slice(0, 100) ?? null,
            findingId: r.findingRef ? (findingIds.get(r.findingRef) ?? null) : null,
            citations: { create: citations },
          },
        });
        counts.risks++;
      }

      for (const m of result.data.maturity) {
        const citations = toCitations(m.evidence, chunks);
        if (!citations || !isWorkstream(m.workstream)) {
          counts.dropped++;
          continue;
        }
        note(citations);
        await tx.maturityAssessment.create({
          data: {
            acquisitionId,
            runId: run.id,
            workstream: m.workstream,
            currentLevel: m.currentLevel,
            rationale: m.rationale.slice(0, 2000),
            citations: { create: citations },
          },
        });
        counts.maturity++;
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
      await tx.auditEvent.create({
        data: { acquisitionId, actorId, action: "assessment.proposed", entityType: "DocumentVersion", entityId: versionId, after: { runId: run.id, ...counts } },
      });
    });
    return { runId: run.id, ...counts };
  } catch (e) {
    await db.extractionRun.update({
      where: { id: run.id },
      data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown error", finishedAt: new Date() },
    });
    throw e;
  }
}

/**
 * Run proposals over every parsed Word or PDF document in the acquisition that hasn't had one yet.
 * In recorded-answers mode, documents without a recording are skipped and listed, not treated as errors.
 */
export async function proposeFromAllDocuments(actorId: string, acquisitionId: string, provider?: LlmProvider) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const versions = await db.documentVersion.findMany({
    where: { acquisitionId, parseStatus: "PARSED", runs: { none: { promptVersion: PROMPT_VERSION, status: "SUCCEEDED" } } },
    include: { document: true },
    orderBy: { createdAt: "asc" },
  });
  const done: string[] = [];
  const skipped: { title: string; reason: string }[] = [];
  for (const v of versions) {
    if (isSpreadsheet(v)) continue;
    try {
      await proposeAssessment(actorId, acquisitionId, v.id, provider);
      done.push(v.document.title);
    } catch (e) {
      skipped.push({ title: v.document.title, reason: e instanceof Error ? e.message : "Unknown error" });
    }
  }
  return { done, skipped };
}
