import { round, requireFinite, type Calculation } from "./calculation";

/**
 * Cash, debt and working capital (PRD FR-06, decision D-30). Whole pounds in, whole pounds out.
 * Every amount goes in as a positive number (a loan of £240,000 is 240000); the formula does the subtracting.
 */
const gbp = (metric: string, formula: string, inputs: Record<string, number>, value: number, note?: string): Calculation => {
  for (const [name, v] of Object.entries(inputs)) requireFinite(name, v);
  return { metric, unit: "GBP", formula, inputs, value: round(value, 0), ...(note ? { note } : {}) };
};

/**
 * Money tied up in day-to-day trading. Deferred income (customers who paid in advance) is included, so a
 * software company often shows a negative figure: its customers fund the business.
 */
export function workingCapital(i: { stock: number; receivables: number; payables: number; deferredIncome: number }): Calculation {
  return gbp("Working capital", "stock + receivables - payables - deferred income", i, i.stock + i.receivables - i.payables - i.deferredIncome);
}

/** Cash less borrowings. Negative means net debt. */
export function netCash(cash: number, bankLoan: number): Calculation {
  return gbp("Net cash", "cash - bank loan", { cash, bankLoan }, cash - bankLoan);
}

/** EBITDA adjusted for working capital movements (each movement signed as in the cash flow: a rise in receivables is negative). */
export function operatingCash(ebitda: number, movements: Record<string, number>): Calculation {
  const change = Object.values(movements).reduce((a, b) => a + b, 0);
  return gbp("Cash from operations, before tax", "EBITDA + working capital movements", { ebitda, ...movements }, ebitda + change);
}

/** Spending on software development held as an asset, plus equipment. */
export function investmentSpending(capitalisedDevelopment: number, otherCapex: number): Calculation {
  return gbp("Development and equipment spending", "capitalised development + other capital expenditure", { capitalisedDevelopment, otherCapex }, capitalisedDevelopment + otherCapex);
}

/** What is left after that spending, before tax, interest, loan repayments and dividends. */
export function cashAfterSpending(operating: number, spending: number): Calculation {
  return gbp("Cash left after spending", "cash from operations - development and equipment spending", { operatingCash: operating, spending }, operating - spending);
}

/** Cash as a share of EBITDA. Can be above 100%, or negative when more is spent than comes in. */
export function cashConversionPct(cash: number, ebitda: number, metric = "Cash conversion"): Calculation {
  requireFinite("cash", cash);
  requireFinite("ebitda", ebitda);
  const base = { metric, unit: "%" as const, formula: "cash / EBITDA × 100", inputs: { cash, ebitda } };
  if (ebitda <= 0) return { ...base, value: null, note: "Cash conversion needs positive EBITDA." };
  return { ...base, value: round((cash / ebitda) * 100) };
}

/** Reported EBITDA if development held as an asset had been charged as a cost. A note for the reader, not an adjustment. */
export function ebitdaIfDevelopmentExpensed(ebitda: number, capitalisedDevelopment: number): Calculation {
  return gbp("EBITDA if development were expensed", "EBITDA - capitalised development", { ebitda, capitalisedDevelopment }, ebitda - capitalisedDevelopment);
}

/** How far one EBITDA figure is above another (negative = below). */
export function ebitdaGap(sellers: number, supported: number): Calculation {
  return gbp("Sellers' adjusted EBITDA above the supported figure", "sellers' adjusted - supported adjusted", { sellers, supported }, sellers - supported);
}
