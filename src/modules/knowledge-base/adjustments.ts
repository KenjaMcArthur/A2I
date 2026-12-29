import { db } from "@/lib/db";
import { controlledRecordsVisibleTo, EDITOR_ROLES, requireAcquisitionAccess, requireAcquisitionAccessWithLevels } from "@/security/access";
import { getProvider, type LlmProvider } from "@/ai";
import { estimateCostUsd } from "@/ai/pricing";
import { Prisma } from "@/generated/prisma/client";
import type { FinancialItemKind } from "@/generated/prisma/enums";
import { adjustmentsOutputSchema, buildUserPrompt, PROMPT_VERSION, SYSTEM_PROMPT } from "@/ai/prompts/propose-adjustments.v1";
import { adjustedEbitda, netCashAfterDebtLike, type Calculation } from "@/modules/finance";
import { isSpreadsheet } from "@/modules/documents/service";
import { textFingerprint } from "@/modules/documents/storage";
import { CATALOGUE_VERSION } from "@/modules/profile-fields/catalogue";
import { getProfile } from "./profile";
import { quoteAppearsIn } from "./quote";
import { formatNumber } from "./values";

/**
 * EBITDA adjustments and debt-like items (D-30 part 2). A document proposes them, or a person adds one by hand;
 * either way each needs an exact quote, and code checks the quote is in the document and holds the amounts.
 * A person approves, corrects or rejects each. Code works out the totals from approved items and compares them
 * with the totals stated in the documents. Approving an item never changes an approved fact.
 */
export class AdjustmentError extends Error {}

const MAX = 1_000_000_000_000;

/** Every number written in a quote: "£96,000", "£1.258 million", "£50k". Signs are ignored. */
export function amountsIn(quote: string): number[] {
  const scale: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };
  return [...quote.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(thousand|million|billion|bn|k|m)?\b/gi)].map((m) => Math.round(Number(m[1].replace(/,/g, "")) * (scale[m[2]?.toLowerCase()] ?? 1) * 100) / 100);
}

/** Is every amount written in at least one of the quotes? Zero is a judgement ("not accepted"), so it needn't be. */
export function amountsQuoted(amounts: (number | null)[], quotes: string[]): boolean {
  const written = new Set(quotes.flatMap(amountsIn));
  return amounts.every((a) => !a || written.has(Math.abs(a)));
}

function checkAmounts(kind: FinancialItemKind, sellers: number | null, supported: number) {
  for (const n of [sellers, supported]) {
    if (n !== null && (!Number.isFinite(n) || Math.abs(n) > MAX)) throw new AdjustmentError("Enter the amounts as numbers, for example 50,000.");
    if (n !== null && n < 0 && kind === "DEBT_LIKE") throw new AdjustmentError("Enter a debt-like item as a positive amount.");
  }
}

export async function proposeAdjustments(actorId: string, acquisitionId: string, versionId: string, provider?: LlmProvider) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const version = await db.documentVersion.findFirst({
    where: { id: versionId, acquisitionId, parseStatus: "PARSED" },
    include: { chunks: { orderBy: { index: "asc" } } },
  });
  if (!version || isSpreadsheet(version)) throw new AdjustmentError("Choose a Word or PDF document.");

  const ai = provider ?? getProvider();
  const run = await db.extractionRun.create({
    data: { acquisitionId, versionId, provider: ai.name, model: ai.model, promptVersion: PROMPT_VERSION, catalogueVersion: CATALOGUE_VERSION, startedById: actorId },
  });
  try {
    const result = await ai.generateStructured({
      system: SYSTEM_PROMPT,
      user: buildUserPrompt(version.chunks.map((c) => ({ section: c.index, locator: c.locator, text: c.text }))),
      schema: adjustmentsOutputSchema,
      fixtureKey: `adjustments/${textFingerprint(version.chunks.map((c) => c.text))}`,
      maxTokens: 8000,
    });
    const chunks = new Map(version.chunks.map((c) => [c.index, c]));
    const counts = { items: 0, dropped: 0, unverified: 0 };

    await db.$transaction(async (tx) => {
      // Earlier unreviewed proposals from this document are replaced; reviewed ones are left alone.
      await tx.financialItem.updateMany({
        where: { acquisitionId, status: "PROPOSED", run: { versionId, promptVersion: PROMPT_VERSION }, NOT: { runId: run.id } },
        data: { status: "SUPERSEDED" },
      });
      for (const i of result.data.items) {
        const cited = i.evidence.map((e) => ({ chunk: chunks.get(e.section), quote: e.quote }));
        const amountsOk = [i.sellersAmount, i.supportedAmount].every((n) => n === null || (Number.isFinite(n) && Math.abs(n) <= MAX && (i.kind === "ADJUSTMENT" || n >= 0)));
        if (!amountsOk || !/^FY\d{4}$/.test(i.period) || cited.some((c) => !c.chunk || !c.quote.trim())) {
          counts.dropped++;
          continue;
        }
        const quoted = amountsQuoted([i.sellersAmount, i.supportedAmount], cited.map((c) => c.quote));
        const citations = cited.map((c) => ({ chunkId: c.chunk!.id, quote: c.quote.slice(0, 1000), quoteVerified: quoted && quoteAppearsIn(c.quote, c.chunk!.text) }));
        if (!citations.every((c) => c.quoteVerified)) counts.unverified++;
        await tx.financialItem.create({
          data: {
            acquisitionId,
            runId: run.id,
            kind: i.kind,
            title: i.title.slice(0, 200),
            period: i.period,
            sellersAmount: i.sellersAmount,
            supportedAmount: i.supportedAmount,
            reason: i.reason.slice(0, 2000),
            citations: { create: citations },
          },
        });
        counts.items++;
      }
      const cost = result.inputTokens ? estimateCostUsd(result.model, result.inputTokens, result.outputTokens) : null;
      await tx.extractionRun.update({
        where: { id: run.id },
        data: { status: "SUCCEEDED", model: result.model, inputTokens: result.inputTokens, outputTokens: result.outputTokens, estimatedCostUsd: cost === null ? null : new Prisma.Decimal(cost.toFixed(4)), finishedAt: new Date() },
      });
      await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "adjustments.proposed", entityType: "DocumentVersion", entityId: versionId, after: { runId: run.id, ...counts } } });
    });
    return counts;
  } catch (e) {
    await db.extractionRun.update({ where: { id: run.id }, data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown error", finishedAt: new Date() } });
    throw e;
  }
}

export type NewAdjustment = { kind: FinancialItemKind; title: string; period: string; sellersAmount: number | null; supportedAmount: number; reason: string; versionId: string; quote: string };

/** Add an item by hand. It starts as a proposal like any other, and its quote is checked in the same way. */
export async function addAdjustment(actorId: string, acquisitionId: string, input: NewAdjustment) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  if (input.kind !== "ADJUSTMENT" && input.kind !== "DEBT_LIKE") throw new AdjustmentError("Choose what kind of item this is.");
  const [title, period, reason, quote] = [input.title, input.period, input.reason, input.quote].map((s) => s.trim());
  if (!title || !reason) throw new AdjustmentError("Give the item a name and a reason.");
  if (!/^FY\d{4}$/.test(period)) throw new AdjustmentError("Enter the year as FY and four digits, for example FY2026.");
  if (!quote) throw new AdjustmentError("Copy the words from the document that support this item.");
  if (quote.length > 1000) throw new AdjustmentError("Shorten the quote to 1,000 characters or fewer.");
  const sellersAmount = input.kind === "DEBT_LIKE" ? null : input.sellersAmount;
  checkAmounts(input.kind, sellersAmount, input.supportedAmount);
  const version = await db.documentVersion.findFirst({ where: { id: input.versionId, acquisitionId, parseStatus: "PARSED" }, include: { chunks: { orderBy: { index: "asc" } } } });
  if (!version) throw new AdjustmentError("Choose the document the quote comes from.");
  const chunk = version.chunks.find((c) => quoteAppearsIn(quote, c.text));
  if (!chunk) throw new AdjustmentError("Those words weren't found in that document. Copy them exactly as they appear.");
  if (!amountsQuoted([sellersAmount, input.supportedAmount], [quote])) throw new AdjustmentError("The quote must include the amounts you entered.");
  return db.$transaction(async (tx) => {
    const item = await tx.financialItem.create({
      data: {
        acquisitionId,
        kind: input.kind,
        title: title.slice(0, 200),
        period,
        sellersAmount,
        supportedAmount: input.supportedAmount,
        reason: reason.slice(0, 2000),
        citations: { create: [{ chunkId: chunk.id, quote, quoteVerified: true }] },
      },
    });
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "adjustment.added", entityType: "FinancialItem", entityId: item.id, after: { title: item.title, period, sellersAmount, supportedAmount: input.supportedAmount, reason } } });
    return item;
  });
}

/** Approve an item, optionally correcting the supported amount (which needs a reason). */
export async function approveAdjustment(actorId: string, acquisitionId: string, id: string, edit?: { supportedAmount: number; note: string }) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const item = await db.financialItem.findFirst({ where: { id, acquisitionId }, include: { citations: true } });
  if (!item) throw new AdjustmentError("Item not found.");
  if (item.status !== "PROPOSED") throw new AdjustmentError("This item has already been reviewed.");
  if (item.citations.length === 0 || !item.citations.every((c) => c.quoteVerified)) {
    throw new AdjustmentError("The quote or an amount in it could not be found in the source, so this can't be approved. Reject it, then add it by hand.");
  }
  const was = Number(item.supportedAmount);
  const supportedAmount = edit?.supportedAmount ?? was;
  checkAmounts(item.kind, null, supportedAmount);
  const changed = supportedAmount !== was;
  if (changed && !edit?.note.trim()) throw new AdjustmentError("Say why you changed the amount.");
  const note = changed ? edit!.note.trim().slice(0, 1000) : null;
  await db.$transaction(async (tx) => {
    // The status in the filter means two people can't both decide the same item.
    const { count } = await tx.financialItem.updateMany({ where: { id, status: "PROPOSED" }, data: { status: "APPROVED", supportedAmount, reviewNote: note, reviewedById: actorId, reviewedAt: new Date() } });
    if (count === 0) throw new AdjustmentError("This item has already been reviewed.");
    await tx.auditEvent.create({
      data: {
        acquisitionId,
        actorId,
        action: changed ? "adjustment.edited_and_approved" : "adjustment.approved",
        entityType: "FinancialItem",
        entityId: id,
        before: changed ? { title: item.title, supportedAmount: was } : undefined,
        after: { title: item.title, supportedAmount, ...(note ? { note } : {}) },
      },
    });
  });
}

/** Reject a proposal, or take back an approval made by mistake. */
export async function rejectAdjustment(actorId: string, acquisitionId: string, id: string, reason: string) {
  await requireAcquisitionAccess(actorId, acquisitionId, EDITOR_ROLES);
  const why = reason.trim().slice(0, 1000);
  if (!why) throw new AdjustmentError("Give a reason for rejecting.");
  const item = await db.financialItem.findFirst({ where: { id, acquisitionId } });
  if (!item) throw new AdjustmentError("Item not found.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.financialItem.updateMany({ where: { id, status: { in: ["PROPOSED", "APPROVED"] } }, data: { status: "REJECTED", reviewNote: why, reviewedById: actorId, reviewedAt: new Date() } });
    if (count === 0) throw new AdjustmentError("This item has already been rejected.");
    await tx.auditEvent.create({ data: { acquisitionId, actorId, action: "adjustment.rejected", entityType: "FinancialItem", entityId: id, before: { status: item.status }, after: { title: item.title, status: "REJECTED", reason: why } } });
  });
}

/** Documents an item can be proposed from or quote (Word or PDF, parsed), limited to what this person can see. */
async function sourceDocuments(acquisitionId: string, levels: Awaited<ReturnType<typeof requireAcquisitionAccessWithLevels>>["levels"]) {
  const versions = await db.documentVersion.findMany({
    where: { acquisitionId, parseStatus: "PARSED", document: { confidentiality: { in: levels } } },
    include: { document: { select: { title: true } }, runs: { where: { promptVersion: PROMPT_VERSION, status: "SUCCEEDED" }, select: { id: true } } },
    orderBy: { createdAt: "asc" },
  });
  return versions.filter((v) => !isSpreadsheet(v)).map((v) => ({ versionId: v.id, title: v.document.title, alreadyRead: v.runs.length > 0 }));
}

export type AdjustmentTotal = { period: string; label: string; calculation: Calculation; stated: { label: string; value: number; agrees: boolean } | null; waiting: number };

export async function getAdjustments(actorId: string, acquisitionId: string) {
  const { levels } = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  const visible = controlledRecordsVisibleTo(levels);
  const [rows, everyItem, profile, documents] = await Promise.all([
    db.financialItem.findMany({
      where: { acquisitionId, status: { not: "SUPERSEDED" }, ...visible },
      include: { citations: { include: { chunk: { select: { locator: true, versionId: true, version: { select: { document: { select: { title: true } } } } } } } } },
      orderBy: [{ kind: "asc" }, { period: "desc" }, { createdAt: "asc" }, { title: "asc" }],
    }),
    db.financialItem.count({ where: { acquisitionId, status: { not: "SUPERSEDED" } } }),
    getProfile(actorId, acquisitionId),
    sourceDocuments(acquisitionId, levels),
  ]);
  const items = rows.map((i) => ({
    ...i,
    sellersAmount: i.sellersAmount === null ? null : Number(i.sellersAmount),
    supportedAmount: Number(i.supportedAmount),
    citations: i.citations.map((c) => ({ quote: c.quote, quoteVerified: c.quoteVerified, locator: c.chunk.locator, versionId: c.chunk.versionId, documentTitle: c.chunk.version.document.title })),
  }));

  const approvedFact = (key: string, period: string) => {
    const f = profile.fields.find((x) => x.field.key === key)?.approved.find((x) => x.period === period);
    return f?.valueNumber == null ? null : Number(f.valueNumber);
  };
  const totals: AdjustmentTotal[] = [];
  const needs: string[] = [];
  // If some items are hidden from this person, a total would be wrong for them, so none is shown.
  const complete = everyItem === rows.length;
  for (const period of complete ? [...new Set(items.filter((i) => i.status === "APPROVED").map((i) => i.period))].sort() : []) {
    const of = (kind: FinancialItemKind, status: "APPROVED" | "PROPOSED") => items.filter((i) => i.kind === kind && i.period === period && i.status === status);
    const add = (label: string, calculation: Calculation, statedKey: string | null, statedLabel: string, waiting: number) => {
      const value = statedKey ? approvedFact(statedKey, period) : null;
      totals.push({ period, label, calculation, waiting, stated: value === null ? null : { label: statedLabel, value, agrees: value === calculation.value } });
    };
    const adjustments = of("ADJUSTMENT", "APPROVED");
    if (adjustments.length) {
      const reported = approvedFact("ebitda", period);
      const waiting = of("ADJUSTMENT", "PROPOSED").length;
      if (reported === null) needs.push(`Approve reported EBITDA for ${period} to see adjusted EBITDA.`);
      else {
        add("Adjusted EBITDA, supported by diligence", adjustedEbitda(reported, adjustments.map((i) => ({ title: i.title, amount: i.supportedAmount }))), "ebitda_supported_adjusted", "Stated by diligence", waiting);
        if (adjustments.some((i) => i.sellersAmount !== null)) add("Adjusted EBITDA, sellers", adjustedEbitda(reported, adjustments.map((i) => ({ title: i.title, amount: i.sellersAmount ?? 0 }))), "ebitda_sellers_adjusted", "Stated by the sellers", waiting);
      }
    }
    const debt = of("DEBT_LIKE", "APPROVED");
    if (debt.length) {
      const net = approvedFact("net_cash", period);
      if (net === null) needs.push(`Approve net cash for ${period} to see it after debt-like items.`);
      else add("Net cash after debt-like items", netCashAfterDebtLike(net, debt.map((i) => ({ title: i.title, amount: i.supportedAmount }))), null, "", of("DEBT_LIKE", "PROPOSED").length);
    }
  }
  return { items, totals, needs, documents };
}

/** One sentence on whether a total matches the one stated in the documents. */
export function comparison(t: AdjustmentTotal): string {
  if (!t.stated) return "";
  const stated = `${t.stated.label}: ${formatNumber(t.stated.value, "GBP")}`;
  if (t.stated.agrees) return `${stated}, the same.`;
  return `${stated}, which is ${formatNumber(Math.abs(t.stated.value - t.calculation.value!), "GBP")} ${t.stated.value > t.calculation.value! ? "more" : "less"} than these items add up to.`;
}

export type Adjustments = Awaited<ReturnType<typeof getAdjustments>>;
