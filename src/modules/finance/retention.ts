import { round, requireFinite, type Calculation } from "./calculation";

/**
 * Retention and concentration from a customer schedule: one row per customer with annual recurring
 * revenue (ARR) at the start and end of the period. Customers who joined during the period
 * (start = 0) are new business and are excluded from retention, as is standard.
 */
export type CustomerRow = { customerId: string; arrStart: number; arrEnd: number };

function checkRows(rows: CustomerRow[]) {
  const seen = new Set<string>();
  for (const r of rows) {
    requireFinite(`ARR start for ${r.customerId}`, r.arrStart);
    requireFinite(`ARR end for ${r.customerId}`, r.arrEnd);
    if (r.arrStart < 0 || r.arrEnd < 0) throw new RangeError(`ARR for ${r.customerId} can't be negative.`);
    if (seen.has(r.customerId)) throw new RangeError(`Customer ${r.customerId} appears twice.`);
    seen.add(r.customerId);
  }
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/**
 * Gross revenue retention: of the ARR we started with, how much did we keep?
 * Each customer counts at most their starting ARR (upsell is ignored), so GRR can't exceed 100%.
 */
export function grossRevenueRetention(rows: CustomerRow[]): Calculation {
  checkRows(rows);
  const existing = rows.filter((r) => r.arrStart > 0);
  const startArr = sum(existing.map((r) => r.arrStart));
  const retained = sum(existing.map((r) => Math.min(r.arrStart, r.arrEnd)));
  const base = {
    metric: "Gross revenue retention",
    unit: "%" as const,
    formula: "sum(min(start ARR, end ARR)) / sum(start ARR) × 100, customers with start ARR > 0",
    inputs: { startArr, retainedArr: retained, customers: existing.length },
  };
  if (startArr === 0) return { ...base, value: null, note: "No customers at the start of the period." };
  return { ...base, value: round((retained / startArr) * 100) };
}

/** Net revenue retention: end ARR from the starting customers (including upsell) / start ARR. */
export function netRevenueRetention(rows: CustomerRow[]): Calculation {
  checkRows(rows);
  const existing = rows.filter((r) => r.arrStart > 0);
  const startArr = sum(existing.map((r) => r.arrStart));
  const endArr = sum(existing.map((r) => r.arrEnd));
  const base = {
    metric: "Net revenue retention",
    unit: "%" as const,
    formula: "sum(end ARR) / sum(start ARR) × 100, customers with start ARR > 0",
    inputs: { startArr, endArrFromExisting: endArr, customers: existing.length },
  };
  if (startArr === 0) return { ...base, value: null, note: "No customers at the start of the period." };
  return { ...base, value: round((endArr / startArr) * 100) };
}

/** Logo churn: share of starting customers with no ARR at the end. */
export function logoChurn(rows: CustomerRow[]): Calculation {
  checkRows(rows);
  const existing = rows.filter((r) => r.arrStart > 0);
  const lost = existing.filter((r) => r.arrEnd === 0).length;
  const base = {
    metric: "Logo churn",
    unit: "%" as const,
    formula: "customers lost / customers at start × 100",
    inputs: { customersAtStart: existing.length, customersLost: lost },
  };
  if (existing.length === 0) return { ...base, value: null, note: "No customers at the start of the period." };
  return { ...base, value: round((lost / existing.length) * 100) };
}

/** Share of end-of-period ARR held by the largest N customers. */
export function topCustomerConcentration(rows: CustomerRow[], n = 5): Calculation {
  checkRows(rows);
  if (!Number.isInteger(n) || n < 1) throw new RangeError("n must be a whole number of at least 1.");
  const ends = rows.map((r) => r.arrEnd).filter((v) => v > 0).sort((a, b) => b - a);
  const top = sum(ends.slice(0, n));
  const all = sum(ends);
  const base = {
    metric: `Top ${n} customer concentration`,
    unit: "%" as const,
    formula: `sum of the ${n} largest end ARR / total end ARR × 100`,
    inputs: { topArr: top, totalArr: all, customers: ends.length },
  };
  if (all === 0) return { ...base, value: null, note: "No ARR at the end of the period." };
  return { ...base, value: round((top / all) * 100) };
}

/** Totals for the schedule: ARR at start and end, and customer counts. */
export function scheduleTotals(rows: CustomerRow[]) {
  checkRows(rows);
  return {
    arrStart: sum(rows.map((r) => r.arrStart)),
    arrEnd: sum(rows.map((r) => r.arrEnd)),
    customersAtStart: rows.filter((r) => r.arrStart > 0).length,
    customersAtEnd: rows.filter((r) => r.arrEnd > 0).length,
    newCustomers: rows.filter((r) => r.arrStart === 0 && r.arrEnd > 0).length,
  };
}
