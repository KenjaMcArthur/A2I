import { requireFinite, round, type Calculation } from "./calculation";

/** EBITDA bridge and net cash after debt-like items (PRD FR-06, decision D-30). Whole pounds. */
type Line = { title: string; amount: number };

/** Inputs keep each line's title. Two lines with the same title are numbered so neither is lost. */
function inputsOf(start: Record<string, number>, lines: Line[]): Record<string, number> {
  const inputs = { ...start };
  for (const l of lines) {
    requireFinite(l.title, l.amount);
    let key = l.title;
    for (let n = 2; key in inputs; n++) key = `${l.title} (${n})`;
    inputs[key] = l.amount;
  }
  return inputs;
}
const total = (lines: Line[]) => lines.reduce((n, l) => n + l.amount, 0);

/** Reported EBITDA plus each adjustment. An adjustment that lowers EBITDA is negative. */
export function adjustedEbitda(reported: number, adjustments: Line[]): Calculation {
  requireFinite("reported EBITDA", reported);
  return { metric: "Adjusted EBITDA", unit: "GBP", formula: "reported EBITDA + adjustments", inputs: inputsOf({ "Reported EBITDA": reported }, adjustments), value: round(reported + total(adjustments), 0) };
}

/** Net cash less items a buyer would treat as debt, each entered as a positive amount. */
export function netCashAfterDebtLike(netCash: number, items: Line[]): Calculation {
  requireFinite("net cash", netCash);
  return { metric: "Net cash after debt-like items", unit: "GBP", formula: "net cash - debt-like items", inputs: inputsOf({ "Net cash": netCash }, items), value: round(netCash - total(items), 0) };
}
