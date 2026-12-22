import { round, requireFinite, type Calculation } from "./calculation";

/**
 * Business case arithmetic for growth initiatives (PRD FR-12, FR-25). Plain, undiscounted measures that a
 * reader can check by hand: a monthly cash profile, payback month, 3-year ROI, the benefit realised in the
 * first six months against the annual run-rate, and a simple sensitivity. Kenja chose these over NPV/IRR
 * (milestone 5 plan, 21 Dec 2026). Every input is a person's estimate; this code only does the sums.
 *
 * Timing: month 1 is the first month after completion (Days 1 to 30).
 * - One-off cost is spread evenly over months 1 to `implementationMonths`.
 * - The benefit starts in `benefitStartMonth` and grows in equal steps to its full monthly run-rate over
 *   `rampMonths` (0 or 1 = full from the start month).
 * - Recurring cost starts in the same month as the benefit (when the change goes live).
 */
export const HORIZON_MONTHS = 36;

export type CaseInputs = {
  /** One-off investment, GBP. */
  oneOffCost: number;
  /** Months over which the one-off cost is spent (at least 1). */
  implementationMonths: number;
  /** Ongoing cost once live, GBP per year. */
  recurringCostPerYear: number;
  /** Full-year benefit at run-rate, GBP of EBITDA (convert revenue first with `revenueToEbitda`). */
  annualBenefit: number;
  /** First month with any benefit, 1 to 36. */
  benefitStartMonth: number;
  /** Months to reach full run-rate (0 = immediately). */
  rampMonths: number;
};

export type MonthRow = { month: number; cost: number; benefit: number; net: number; cumulative: number };

export function checkCase(c: CaseInputs) {
  for (const k of ["oneOffCost", "implementationMonths", "recurringCostPerYear", "annualBenefit", "benefitStartMonth", "rampMonths"] as const) requireFinite(k, c[k]);
  if (c.oneOffCost < 0 || c.recurringCostPerYear < 0 || c.annualBenefit < 0) throw new RangeError("Costs and benefits can't be negative.");
  if (!Number.isInteger(c.implementationMonths) || c.implementationMonths < 1 || c.implementationMonths > HORIZON_MONTHS) throw new RangeError("Implementation months must be a whole number from 1 to 36.");
  if (!Number.isInteger(c.benefitStartMonth) || c.benefitStartMonth < 1 || c.benefitStartMonth > HORIZON_MONTHS) throw new RangeError("The benefit start month must be a whole number from 1 to 36.");
  if (!Number.isInteger(c.rampMonths) || c.rampMonths < 0 || c.rampMonths > 24) throw new RangeError("Ramp-up months must be a whole number from 0 to 24.");
}

/** Share of full run-rate reached in a month (0 to 1). */
export function rampFraction(month: number, startMonth: number, rampMonths: number): number {
  if (month < startMonth) return 0;
  return Math.min(1, (month - startMonth + 1) / Math.max(1, rampMonths));
}

/** Exact (unrounded) monthly figures. Totals are added up from these and rounded once, at the end. */
function exactProfile(c: CaseInputs): MonthRow[] {
  checkCase(c);
  const rows: MonthRow[] = [];
  let cumulative = 0;
  for (let month = 1; month <= HORIZON_MONTHS; month++) {
    const oneOff = month <= c.implementationMonths ? c.oneOffCost / c.implementationMonths : 0;
    const recurring = month >= c.benefitStartMonth ? c.recurringCostPerYear / 12 : 0;
    const benefit = (c.annualBenefit / 12) * rampFraction(month, c.benefitStartMonth, c.rampMonths);
    const cost = oneOff + recurring;
    cumulative += benefit - cost;
    rows.push({ month, cost, benefit, net: benefit - cost, cumulative });
  }
  return rows;
}

/** The month-by-month cash profile over 36 months, shown in whole pounds. */
export function cashProfile(c: CaseInputs): MonthRow[] {
  return exactProfile(c).map((r) => ({ month: r.month, cost: round(r.cost, 0), benefit: round(r.benefit, 0), net: round(r.net, 0), cumulative: round(r.cumulative, 0) }));
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** First month in which the cumulative net cash is back to zero or above. Null if not within 36 months. */
export function paybackMonth(c: CaseInputs): Calculation {
  const rows = exactProfile(c);
  const base = { metric: "Payback", unit: "count" as const, formula: "first month where cumulative (benefit - cost) ≥ 0", inputs: { oneOffCost: c.oneOffCost, annualBenefit: c.annualBenefit } };
  if (c.oneOffCost === 0 && c.recurringCostPerYear === 0) return { ...base, value: 0, note: "No cost, so nothing to pay back." };
  // Payback is reached once the cumulative position has been negative and returns to zero or above.
  let wasNegative = false;
  for (const r of rows) {
    if (r.cumulative < -0.005) wasNegative = true; // ignore floating-point dust below half a penny
    else if (wasNegative) return { ...base, value: r.month };
  }
  return { ...base, value: null, note: "Not paid back within 36 months." };
}

/** Return on investment over 36 months: (total benefit - total cost) / total cost. */
export function roi3Year(c: CaseInputs): Calculation {
  const rows = exactProfile(c);
  const benefit = round(sum(rows.map((r) => r.benefit)), 0);
  const cost = round(sum(rows.map((r) => r.cost)), 0);
  const base = { metric: "3-year ROI", unit: "%" as const, formula: "(total benefit - total cost) / total cost × 100, months 1 to 36", inputs: { totalBenefit: benefit, totalCost: cost } };
  if (cost === 0) return { ...base, value: null, note: "ROI needs a cost." };
  return { ...base, value: round(((benefit - cost) / cost) * 100) };
}

/** Benefit realised in months 1 to 6 (the six-month plan), to set against the annual run-rate. */
export function sixMonthBenefit(c: CaseInputs): Calculation {
  const value = round(sum(exactProfile(c).slice(0, 6).map((r) => r.benefit)), 0);
  return { metric: "Benefit realised in first six months", unit: "GBP", formula: "sum of monthly benefit, months 1 to 6", inputs: { annualBenefit: c.annualBenefit, benefitStartMonth: c.benefitStartMonth, rampMonths: c.rampMonths }, value };
}

/** Incremental EBITDA at full run-rate: annual benefit less recurring cost (one-off cost is excluded). */
export function runRateEbitda(c: CaseInputs): Calculation {
  checkCase(c);
  return { metric: "Incremental EBITDA at run-rate", unit: "GBP", formula: "annual benefit - recurring cost per year", inputs: { annualBenefit: c.annualBenefit, recurringCostPerYear: c.recurringCostPerYear }, value: round(c.annualBenefit - c.recurringCostPerYear, 0) };
}

/** A revenue benefit expressed as EBITDA using the approved gross margin. */
export function revenueToEbitda(revenue: number, grossMarginPct: number): Calculation {
  requireFinite("revenue", revenue);
  requireFinite("grossMarginPct", grossMarginPct);
  if (grossMarginPct < 0 || grossMarginPct > 100) throw new RangeError("Gross margin must be between 0% and 100%.");
  return { metric: "EBITDA from revenue benefit", unit: "GBP", formula: "revenue × gross margin %", inputs: { revenue, grossMarginPct }, value: round((revenue * grossMarginPct) / 100, 0) };
}

export type CaseSummary = {
  payback: Calculation;
  roi: Calculation;
  sixMonth: Calculation;
  runRate: Calculation;
  oneOffCost: number;
  annualBenefit: number;
};

export function summariseCase(c: CaseInputs): CaseSummary {
  return { payback: paybackMonth(c), roi: roi3Year(c), sixMonth: sixMonthBenefit(c), runRate: runRateEbitda(c), oneOffCost: c.oneOffCost, annualBenefit: c.annualBenefit };
}

/** Sensitivity on the base case: benefit 20% lower, and all costs 20% higher. */
export function sensitivity(c: CaseInputs, pct = 20) {
  const lowBenefit = { ...c, annualBenefit: c.annualBenefit * (1 - pct / 100) };
  const highCost = { ...c, oneOffCost: c.oneOffCost * (1 + pct / 100), recurringCostPerYear: c.recurringCostPerYear * (1 + pct / 100) };
  return {
    pct,
    benefitDown: { payback: paybackMonth(lowBenefit), roi: roi3Year(lowBenefit) },
    costUp: { payback: paybackMonth(highCost), roi: roi3Year(highCost) },
  };
}

export type EnvelopeInputs = {
  /** Costs of 100-day plan activities, GBP (one-off). */
  planCosts: number[];
  /** Approved initiatives' base cases. */
  initiatives: CaseInputs[];
  /** Contingency on all one-off costs, percent. */
  contingencyPct: number;
};

/** The consolidated investment envelope (FR-25): one-off spend, contingency, recurring cost and benefits. */
export function investmentEnvelope(e: EnvelopeInputs) {
  requireFinite("contingencyPct", e.contingencyPct);
  if (e.contingencyPct < 0 || e.contingencyPct > 100) throw new RangeError("Contingency must be between 0% and 100%.");
  e.planCosts.forEach((x, i) => {
    requireFinite(`plan cost ${i + 1}`, x);
    if (x < 0) throw new RangeError("Plan costs can't be negative.");
  });
  e.initiatives.forEach(checkCase);
  const plan = sum(e.planCosts);
  const growth = sum(e.initiatives.map((c) => c.oneOffCost));
  const oneOff = plan + growth;
  const contingency = round((oneOff * e.contingencyPct) / 100, 0);
  const recurring = sum(e.initiatives.map((c) => c.recurringCostPerYear));
  const runRate = sum(e.initiatives.map((c) => c.annualBenefit));
  const sixMonth = sum(e.initiatives.map((c) => sixMonthBenefit(c).value ?? 0));
  const total = oneOff + contingency;
  return {
    planOneOff: plan,
    growthOneOff: growth,
    contingency,
    totalInvestment: total,
    recurringCostPerYear: recurring,
    annualBenefit: runRate,
    sixMonthBenefit: sixMonth,
    runRateEbitda: runRate - recurring,
    formula: "total investment = (plan one-off costs + growth one-off costs) × (1 + contingency %)",
  };
}

/** One-off costs added up per group (for example per workstream), largest first; ties by name. */
export function costByGroup(items: { group: string; cost: number }[]): { group: string; total: number; count: number }[] {
  const totals = new Map<string, { total: number; count: number }>();
  for (const i of items) {
    requireFinite(`cost for ${i.group}`, i.cost);
    if (i.cost < 0) throw new RangeError("Costs can't be negative.");
    const t = totals.get(i.group) ?? { total: 0, count: 0 };
    totals.set(i.group, { total: t.total + i.cost, count: t.count + 1 });
  }
  return [...totals.entries()].map(([group, t]) => ({ group, ...t })).sort((a, b) => b.total - a.total || a.group.localeCompare(b.group));
}
