/**
 * Generates the synthetic Project Atlas financial pack (pnpm atlas:generate-financials):
 *   test-data/project-atlas/synthetic-documents/03-financial-pack.xlsx
 *
 * Two sheets in the A2IK financial data template (fin-template.v1):
 *   "P&L"        FY2024 and FY2025 management accounts, matching the Information Memorandum
 *   "Customers"  480 fictional customers with ARR at 31 March 2024 and 31 March 2025
 *
 * The customer schedule is built so that, worked out by the financial engine, it gives exactly the
 * figures the IM claims (GRR 92%, NRR 103%, ARR GBP 4.1m, 480 customers) and fills two of the IM's
 * gaps (logo churn and top-5 concentration). A seeded random generator keeps it the same every run.
 * Everything here is fictional.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import {
  grossRevenueRetention,
  logoChurn,
  netRevenueRetention,
  scheduleTotals,
  topCustomerConcentration,
  type CustomerRow,
} from "../src/modules/finance";

const OUT = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/03-financial-pack.xlsx");

/** Small deterministic random number generator (mulberry32), so the data is identical every time. */
function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = seeded(20260301);

/** Split a whole-pound total into n positive parts, in steps of 100, proportional to weights. */
function split(totalGbp: number, weights: number[]): number[] {
  const sumW = weights.reduce((a, b) => a + b, 0);
  const parts = weights.map((w) => Math.max(100, Math.round((totalGbp * w) / sumW / 100) * 100));
  parts[parts.length - 1] += totalGbp - parts.reduce((a, b) => a + b, 0); // exact total
  if (parts.some((p) => p <= 0)) throw new Error("split produced a non-positive part");
  return parts;
}

// ---- Targets (from the IM and the canonical Atlas fact sheet) ----
const START_ARR = 3_800_000; // ARR at 31 March 2024 from customers who were already customers
const GRR = 0.92; // retained = 3,496,000
const NRR = 1.03; // end ARR from those customers = 3,914,000
const END_ARR = 4_100_000; // total ARR at 31 March 2025
const STARTING_CUSTOMERS = 470;
const CHURNED = 22;
const NEW_CUSTOMERS = 32; // 470 - 22 + 32 = 480

const retained = Math.round(START_ARR * GRR);
const endFromExisting = Math.round(START_ARR * NRR);
const totalLoss = START_ARR - retained; // churn + downsell
const upsell = endFromExisting - retained;
const newArr = END_ARR - endFromExisting;

// ---- Starting customers: five large accounts, then a long tail of smaller employers ----
const large = [152_000, 131_000, 118_000, 104_000, 96_000];
const tailWeights = Array.from({ length: STARTING_CUSTOMERS - large.length }, () => Math.exp(random() * 2.2));
const tail = split(START_ARR - large.reduce((a, b) => a + b, 0), tailWeights);
const starts = [...large, ...tail];

const rows: CustomerRow[] = starts.map((arr, i) => ({ customerId: `ATL-${String(i + 1).padStart(4, "0")}`, arrStart: arr, arrEnd: arr }));

// Churn is concentrated among the smallest customers (as the IM says).
const bySize = [...rows.keys()].sort((a, b) => rows[a].arrStart - rows[b].arrStart);
const churnIdx = bySize.slice(0, 120).sort(() => random() - 0.5).slice(0, CHURNED);
let churnLoss = 0;
for (const i of churnIdx) {
  churnLoss += rows[i].arrStart;
  rows[i].arrEnd = 0;
}

// Downsell makes up the rest of the loss; upsell spread across other mid-size customers.
const others = [...rows.keys()].filter((i) => i >= large.length && !churnIdx.includes(i));
const shuffled = others.sort(() => random() - 0.5);
const downIdx = shuffled.slice(0, 160);
const upIdx = shuffled.slice(160, 260);
const downAmounts = split(totalLoss - churnLoss, downIdx.map((i) => rows[i].arrStart));
downIdx.forEach((i, k) => {
  if (downAmounts[k] >= rows[i].arrStart) throw new Error("downsell larger than the customer");
  rows[i].arrEnd -= downAmounts[k];
});
const upAmounts = split(upsell, upIdx.map(() => 0.5 + random()));
upIdx.forEach((i, k) => (rows[i].arrEnd += upAmounts[k]));

// New customers won during FY2025.
const newAmounts = split(newArr, Array.from({ length: NEW_CUSTOMERS }, () => 0.5 + random()));
newAmounts.forEach((arr, k) => rows.push({ customerId: `ATL-${String(STARTING_CUSTOMERS + k + 1).padStart(4, "0")}`, arrStart: 0, arrEnd: arr }));

// ---- Check the schedule with the financial engine before writing it ----
const totals = scheduleTotals(rows);
const check = {
  grr: grossRevenueRetention(rows).value,
  nrr: netRevenueRetention(rows).value,
  churn: logoChurn(rows).value,
  top5: topCustomerConcentration(rows, 5).value,
  ...totals,
};
if (check.grr !== 92 || check.nrr !== 103 || totals.arrEnd !== END_ARR || totals.customersAtEnd !== 480) {
  throw new Error(`Schedule does not hit the targets: ${JSON.stringify(check)}`);
}

// ---- P&L (management accounts). Lines add up; the checks run again when the file is imported. ----
const pnl: [string, string, number, number][] = [
  ["revenue_recurring", "Recurring revenue (subscriptions, support, managed payroll)", 3_510_000, 3_952_000],
  ["revenue_services", "Implementation and services", 702_000, 780_000],
  ["revenue_other", "Other revenue", 468_000, 468_000],
  ["revenue", "Total revenue", 4_680_000, 5_200_000],
  ["cost_of_sales", "Cost of sales", 1_310_400, 1_404_000],
  ["gross_profit", "Gross profit", 3_369_600, 3_796_000],
  ["operating_expenses", "Operating expenses (excluding depreciation and amortisation)", 2_620_800, 2_860_000],
  ["ebitda", "EBITDA", 748_800, 936_000],
];

async function main() {
  const fixed = new Date("2026-03-01T00:00:00Z");
  const wb = new ExcelJS.Workbook();
  wb.creator = "A2IK synthetic test data generator";
  wb.created = fixed;
  wb.modified = fixed;

  const header = (ws: ExcelJS.Worksheet, title: string) => {
    ws.addRow(["A2IK financial data template", "fin-template.v1"]);
    ws.addRow(["Company", "Atlas People Software Ltd (fictional, synthetic test data)"]);
    ws.addRow(["Basis", "Management accounts, unaudited"]);
    ws.addRow(["Currency", "GBP"]);
    ws.addRow([title]);
  };

  const p = wb.addWorksheet("P&L");
  header(p, "Income statement, years ended 31 March");
  p.addRow(["Key", "Line item", "FY2024", "FY2025"]);
  for (const r of pnl) p.addRow(r);
  p.getColumn(2).width = 60;

  const c = wb.addWorksheet("Customers");
  header(c, "Annual recurring revenue by customer");
  c.addRow(["Customer ID", "Segment", "ARR 31 March 2024", "ARR 31 March 2025"]);
  for (const r of rows) {
    const segment = r.arrEnd >= 50_000 || r.arrStart >= 50_000 ? "Enterprise" : r.arrEnd >= 10_000 || r.arrStart >= 10_000 ? "Mid-market" : "Small";
    c.addRow([r.customerId, segment, r.arrStart, r.arrEnd]);
  }
  c.addRow(["Total", "", totals.arrStart, totals.arrEnd]);

  writeFileSync(OUT, Buffer.from(await wb.xlsx.writeBuffer()));
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
  console.log("Engine check:", check);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
