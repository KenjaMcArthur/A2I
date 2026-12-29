import type { Prisma } from "@/generated/prisma/client";

/** A comparable form of a fact's value, used to spot conflicts (62 vs 58 employees). */
export function comparableValue(fact: { valueNumber: Prisma.Decimal | null; valueText: string }): string {
  if (fact.valueNumber !== null) return `n:${Number(fact.valueNumber)}`;
  return `t:${fact.valueText.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

/** Facts about the same field and period belong together (FY2024 and FY2025 revenue don't conflict). */
export function slotKey(fact: { fieldKey: string; period: string | null }): string {
  return `${fact.fieldKey}|${(fact.period ?? "").trim().toLowerCase()}`;
}

/** Display a fact's value, e.g. "GBP 5.2 million" stays as written; numbers are formatted for the UK. */
export function formatNumber(value: Prisma.Decimal | number | null, unit: string | null): string | null {
  if (value === null) return null;
  const n = Number(value);
  if (unit === "GBP") return `${Math.round(n) < 0 ? "-" : ""}£${Math.abs(n).toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;
  if (unit === "%") return `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })}%`;
  if (unit === "year") return String(n);
  return n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
}

/**
 * Read a number a reviewer typed: "5,200,000", "£5.2m", "936k" or "18%". Empty means "no number".
 * Returns "invalid" rather than guessing when the input can't be read.
 */
export function parseNumberInput(raw: string): number | null | "invalid" {
  const cleaned = raw.replace(/[,\s£$€%]/g, "").toLowerCase();
  if (cleaned === "") return null;
  const match = cleaned.match(/^(-?\d+(?:\.\d+)?)(k|m|bn)?$/);
  if (!match) return "invalid";
  const multipliers: Record<string, number> = { k: 1e3, m: 1e6, bn: 1e9 };
  return Number(match[1]) * (match[2] ? multipliers[match[2]] : 1);
}
