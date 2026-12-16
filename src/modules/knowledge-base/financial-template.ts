import {
  grossRevenueRetention,
  growthPct,
  logoChurn,
  marginPct,
  netRevenueRetention,
  sharePct,
  topCustomerConcentration,
  type Calculation,
  type CustomerRow,
} from "@/modules/finance";

/**
 * Reads a workbook in the A2IK financial data template (fin-template.v1) with ordinary code. No AI.
 *
 * A spreadsheet in a known layout doesn't need a language model: the labels and cells say exactly what
 * each number is. Stated figures (revenue, gross profit, EBITDA, ARR) become proposed facts whose
 * evidence is the row they came from. Ratios (growth, margins, retention, churn, concentration) are
 * worked out by the financial engine and proposed as CALCULATED facts that keep their formula and inputs.
 * People still approve every one.
 */
export const TEMPLATE_VERSION = "fin-template.v1";
const TEMPLATE_TITLE = "A2IK financial data template";

export type Chunk = { id: string; locator: string; text: string };

export type ProposedFact = {
  fieldKey: string;
  valueText: string;
  valueNumber: number | null;
  unit: string | null;
  period: string | null;
  sourceType: "AUDITED" | "MANAGEMENT" | "ESTIMATE" | "ASSUMPTION" | "UNKNOWN" | "CALCULATED";
  confidence: "HIGH" | "MEDIUM" | "LOW";
  evidence: { chunkId: string; quote: string }[];
  calculation?: Calculation & { engine: string };
};

export type TemplateResult = { facts: ProposedFact[]; checks: { topic: string; note: string; page: null }[] };

export class TemplateNotRecognisedError extends Error {
  constructor() {
    super(
      "This workbook doesn't follow the A2IK financial data template, so it can't be read without AI. AI extraction is switched off for now (decision D-11).",
    );
    this.name = "TemplateNotRecognisedError";
  }
}

type Row = { chunk: Chunk; sheet: string; rowNumber: number; cells: string[] };

/** Rebuild sheet rows from stored chunks (locator "Sheet!A5:D5", text "a | b | c | d"). */
function toRows(chunks: Chunk[]): Row[] {
  return chunks.map((chunk) => {
    const match = chunk.locator.match(/^(.*)!A(\d+):[A-Z]+\d+$/);
    if (!match) throw new TemplateNotRecognisedError();
    return { chunk, sheet: match[1], rowNumber: Number(match[2]), cells: chunk.text.split(" | ") };
  });
}

const num = (cell: string | undefined): number | null => {
  if (cell === undefined || cell.trim() === "") return null;
  const n = Number(cell);
  return Number.isFinite(n) ? n : null;
};

const gbp = (n: number) => `GBP ${n.toLocaleString("en-GB")}`;

const ENGINE = "finance-engine.v1";

function calculated(fieldKey: string, period: string | null, calc: Calculation, rows: Row[]): ProposedFact | null {
  if (calc.value === null) return null;
  return {
    fieldKey,
    valueText: `${calc.value}%`,
    valueNumber: calc.value,
    unit: "%",
    period,
    sourceType: "CALCULATED",
    confidence: "HIGH",
    evidence: rows.map((r) => ({ chunkId: r.chunk.id, quote: r.chunk.text })),
    calculation: { ...calc, engine: ENGINE },
  };
}

export function readFinancialTemplate(chunks: Chunk[]): TemplateResult {
  const rows = toRows(chunks);
  const sheet = (name: string) => rows.filter((r) => r.sheet === name);
  const pnl = sheet("P&L");
  const customers = sheet("Customers");
  if (pnl.length === 0 || pnl[0].cells[0] !== TEMPLATE_TITLE || pnl[0].cells[1] !== TEMPLATE_VERSION) {
    throw new TemplateNotRecognisedError();
  }

  const facts: ProposedFact[] = [];
  const checks: TemplateResult["checks"] = [];
  const basis = pnl.find((r) => r.cells[0] === "Basis")?.cells[1] ?? "";
  const sourceType = /\baudited\b/i.test(basis) && !/unaudited/i.test(basis) ? "AUDITED" : "MANAGEMENT";

  // ---- P&L: header row "Key | Line item | FY2024 | FY2025", then one row per key ----
  const headerIndex = pnl.findIndex((r) => r.cells[0] === "Key");
  if (headerIndex < 0) throw new TemplateNotRecognisedError();
  const periods = pnl[headerIndex].cells.slice(2);
  const lines = new Map(pnl.slice(headerIndex + 1).map((r) => [r.cells[0], r]));
  const value = (key: string, p: number) => num(lines.get(key)?.cells[2 + p]);

  for (const [key, fieldKey] of [["revenue", "revenue"], ["gross_profit", "gross_profit"], ["ebitda", "ebitda"]] as const) {
    const row = lines.get(key);
    if (!row) continue;
    periods.forEach((period, p) => {
      const v = value(key, p);
      if (v === null) return;
      facts.push({
        fieldKey,
        valueText: gbp(v),
        valueNumber: v,
        unit: "GBP",
        period,
        sourceType,
        confidence: "HIGH",
        evidence: [{ chunkId: row.chunk.id, quote: row.chunk.text }],
      });
    });
  }

  // Arithmetic checks: the P&L must add up before anything is built on it.
  periods.forEach((period, p) => {
    const parts = [...lines.keys()].filter((k) => k.startsWith("revenue_")).map((k) => value(k, p) ?? 0);
    const revenue = value("revenue", p);
    const check = (ok: boolean, what: string) =>
      checks.push({ topic: `${period} check`, note: `${what}: ${ok ? "adds up" : "DOES NOT add up, review before approving"}`, page: null });
    if (revenue !== null && parts.length) check(parts.reduce((a, b) => a + b, 0) === revenue, "Revenue lines = total revenue");
    const gp = value("gross_profit", p);
    const cos = value("cost_of_sales", p);
    if (revenue !== null && gp !== null && cos !== null) check(revenue - cos === gp, "Revenue - cost of sales = gross profit");
    const ebitda = value("ebitda", p);
    const opex = value("operating_expenses", p);
    if (gp !== null && ebitda !== null && opex !== null) check(gp - opex === ebitda, "Gross profit - operating expenses = EBITDA");
  });

  // Calculated ratios per period, and growth for each period after the first.
  const revRow = lines.get("revenue");
  periods.forEach((period, p) => {
    const revenue = value("revenue", p);
    const ebitda = value("ebitda", p);
    const recurring = value("revenue_recurring", p);
    if (revenue !== null && ebitda !== null && revRow) {
      const f = calculated("ebitda_margin_pct", period, marginPct(ebitda, revenue), [lines.get("ebitda")!, revRow]);
      if (f) facts.push(f);
    }
    if (revenue !== null && recurring !== null && revRow) {
      const f = calculated("recurring_revenue_pct", period, sharePct(recurring, revenue, "Recurring revenue share"), [lines.get("revenue_recurring")!, revRow]);
      if (f) facts.push(f);
    }
    const prior = p > 0 ? value("revenue", p - 1) : null;
    if (revenue !== null && prior !== null && revRow) {
      const f = calculated("revenue_growth_pct", period, growthPct(revenue, prior), [revRow]);
      if (f) facts.push(f);
    }
  });

  // ---- Customers: header "Customer ID | Segment | ARR <start date> | ARR <end date>", rows, then "Total" ----
  const custHeader = customers.findIndex((r) => r.cells[0] === "Customer ID");
  if (custHeader >= 0) {
    const startLabel = customers[custHeader].cells[2]?.replace(/^ARR\s*/, "") ?? "";
    const endLabel = customers[custHeader].cells[3]?.replace(/^ARR\s*/, "") ?? "";
    const totalRow = customers.find((r) => r.cells[0] === "Total");
    const dataRows = customers.slice(custHeader + 1).filter((r) => r !== totalRow);
    const schedule: CustomerRow[] = dataRows.map((r) => ({ customerId: r.cells[0], arrStart: num(r.cells[2]) ?? 0, arrEnd: num(r.cells[3]) ?? 0 }));
    const fy = endLabel.match(/(\d{4})$/) ? `FY${endLabel.match(/(\d{4})$/)![1]}` : null;
    const evidenceRows = [customers[custHeader], ...(totalRow ? [totalRow] : [])];
    const rowRange = `${dataRows.length} customer rows (${dataRows[0]?.chunk.locator.split("!")[1].split(":")[0]} to ${dataRows.at(-1)?.chunk.locator.split(":")[1]})`;

    const endTotal = schedule.reduce((a, r) => a + r.arrEnd, 0);
    if (totalRow) {
      const stated = num(totalRow.cells[3]);
      checks.push({ topic: "Customer schedule check", note: `Customer rows add up to the stated ARR total: ${stated === endTotal ? "yes" : "NO, review before approving"}`, page: null });
      if (stated !== null) {
        facts.push({
          fieldKey: "arr",
          valueText: gbp(stated),
          valueNumber: stated,
          unit: "GBP",
          period: endLabel,
          sourceType,
          confidence: "HIGH",
          evidence: [{ chunkId: totalRow.chunk.id, quote: totalRow.chunk.text }],
        });
      }
    }

    const withRange = (f: ProposedFact | null) => {
      if (!f) return;
      f.calculation = { ...f.calculation!, inputs: { ...f.calculation!.inputs }, note: [f.calculation!.note, `From ${rowRange}; periods ${startLabel} to ${endLabel}.`].filter(Boolean).join(" ") };
      facts.push(f);
    };
    withRange(calculated("grr_pct", fy, grossRevenueRetention(schedule), evidenceRows));
    withRange(calculated("nrr_pct", fy, netRevenueRetention(schedule), evidenceRows));
    withRange(calculated("logo_churn_pct", fy, logoChurn(schedule), evidenceRows));
    withRange(calculated("top5_customer_concentration_pct", endLabel, topCustomerConcentration(schedule, 5), evidenceRows));

    const count = schedule.filter((r) => r.arrEnd > 0).length;
    facts.push({
      fieldKey: "customer_count",
      valueText: `${count} customers`,
      valueNumber: count,
      unit: "customers",
      period: null,
      sourceType: "CALCULATED",
      confidence: "HIGH",
      evidence: evidenceRows.map((r) => ({ chunkId: r.chunk.id, quote: r.chunk.text })),
      calculation: {
        metric: "Customer count",
        value: count,
        unit: "count",
        formula: `customers with ARR at ${endLabel} > 0`,
        inputs: { rows: dataRows.length, customers: count },
        note: `From ${rowRange}.`,
        engine: ENGINE,
      },
    });
  }

  return { facts, checks };
}
