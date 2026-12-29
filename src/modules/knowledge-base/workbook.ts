/** Shared by the code that reads Excel workbooks in a known layout (no AI). */
import type { Calculation } from "@/modules/finance";

export type Chunk = { id: string; locator: string; text: string };

export type SourceType = "AUDITED" | "MANAGEMENT" | "ESTIMATE" | "ASSUMPTION" | "UNKNOWN" | "CALCULATED";

export type ProposedFact = {
  fieldKey: string;
  valueText: string;
  valueNumber: number | null;
  unit: string | null;
  period: string | null;
  sourceType: SourceType;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  evidence: { chunkId: string; quote: string }[];
  calculation?: Calculation & { engine: string };
};

export type TemplateResult = { facts: ProposedFact[]; checks: { topic: string; note: string; page: null }[] };

export class TemplateNotRecognisedError extends Error {
  constructor() {
    super(
      "This workbook doesn't follow the A2IK financial data template or statements layout, so it can't be read without AI. AI extraction is switched off for now (decision D-11).",
    );
    this.name = "TemplateNotRecognisedError";
  }
}

export type Row = { chunk: Chunk; sheet: string; rowNumber: number; cells: string[] };

/** Rebuild sheet rows from stored chunks (locator "Sheet!A5:D5", text "a | b | c | d"). */
export function toRows(chunks: Chunk[]): Row[] {
  return chunks.map((chunk) => {
    const match = chunk.locator.match(/^(.*)!A(\d+):[A-Z]+\d+$/);
    if (!match) throw new TemplateNotRecognisedError();
    return { chunk, sheet: match[1], rowNumber: Number(match[2]), cells: chunk.text.split(" | ") };
  });
}

export const num = (cell: string | undefined): number | null => {
  if (cell === undefined || cell.trim() === "") return null;
  const n = Number(cell);
  return Number.isFinite(n) ? n : null;
};

export const gbpText = (n: number) => `GBP ${n.toLocaleString("en-GB")}`;

export const ENGINE = "finance-engine.v1";

/**
 * Whether one year's figures are audited, from what the workbook says about itself, for example
 * "unaudited for FY2026. Statutory audits are complete for earlier years". A year the text says nothing
 * about is UNKNOWN, never assumed to be audited. With no mention of audits at all, figures are the
 * company's own (MANAGEMENT).
 */
export function auditStatus(period: string | null, text: string): SourceType {
  const basis = text.replace(/\bnot (?:yet |been )*audited\b/gi, "unaudited");
  if (!/\baudit(?:ed|s)\b|unaudited/i.test(basis)) return "MANAGEMENT";
  const unauditedText = [...basis.matchAll(/unaudited(?: for)? ([^.]*)|([^.]*?) (?:is|are) unaudited/gi)].map((m) => m[1] ?? m[2]).join(" ");
  const unaudited: string[] = unauditedText.match(/FY\d{4}/g) ?? [];
  if (unaudited.length === 0) return /unaudited/i.test(basis) ? "MANAGEMENT" : "AUDITED";
  if (!period) return "UNKNOWN";
  if (unaudited.includes(period)) return "MANAGEMENT";
  const earlierAudited = /audits? (?:is|are) complete for (?:the )?earlier years|earlier years (?:is|are) audited/i.test(basis);
  return earlierAudited && period < [...unaudited].sort()[0] ? "AUDITED" : "UNKNOWN";
}
