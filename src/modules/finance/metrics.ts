import { round, requireFinite, type Calculation } from "./calculation";

/** Year-on-year growth: (current - prior) / prior. Undefined when prior is zero or negative. */
export function growthPct(current: number, prior: number, metric = "Revenue growth"): Calculation {
  requireFinite("current", current);
  requireFinite("prior", prior);
  const base = { metric, unit: "%" as const, formula: "(current - prior) / prior × 100", inputs: { current, prior } };
  if (prior <= 0) return { ...base, value: null, note: "Growth can't be calculated from a zero or negative base." };
  return { ...base, value: round(((current - prior) / prior) * 100) };
}

/** A profit measure as a share of revenue, e.g. EBITDA margin. */
export function marginPct(profit: number, revenue: number, metric = "EBITDA margin"): Calculation {
  requireFinite("profit", profit);
  requireFinite("revenue", revenue);
  const base = { metric, unit: "%" as const, formula: "profit / revenue × 100", inputs: { profit, revenue } };
  if (revenue <= 0) return { ...base, value: null, note: "A margin needs positive revenue." };
  return { ...base, value: round((profit / revenue) * 100) };
}

/** A part as a share of a total, e.g. recurring revenue as % of revenue. */
export function sharePct(part: number, total: number, metric: string): Calculation {
  requireFinite("part", part);
  requireFinite("total", total);
  const base = { metric, unit: "%" as const, formula: "part / total × 100", inputs: { part, total } };
  if (total <= 0) return { ...base, value: null, note: "A share needs a positive total." };
  if (part < 0) return { ...base, value: null, note: "A share can't be negative." };
  return { ...base, value: round((part / total) * 100) };
}

/** Sum of line items, e.g. revenue lines into total revenue. Whole pounds in, whole pounds out. */
export function total(values: number[], metric: string): Calculation {
  values.forEach((v, i) => requireFinite(`value ${i + 1}`, v));
  const inputs = Object.fromEntries(values.map((v, i) => [`line${i + 1}`, v]));
  return { metric, unit: "GBP", formula: "sum of lines", inputs, value: round(values.reduce((a, b) => a + b, 0), 2) };
}
