import {
  cashAfterSpending,
  cashConversionPct,
  investmentSpending,
  netCash,
  operatingCash,
  workingCapital,
  type Calculation,
} from "@/modules/finance";
import { auditStatus, ENGINE, gbpText, num, TemplateNotRecognisedError, toRows, type Chunk, type ProposedFact, type Row, type TemplateResult } from "./workbook";

/**
 * Reads a workbook with "Balance sheet" and "Cash flow" sheets (layout fin-statements.v1) with ordinary code.
 * No AI (decision D-30). Rows are recognised by their label. Stated figures become proposed facts citing their
 * row; working capital, net cash and cash conversion are worked out by the finance engine and keep their
 * formula and inputs. People still approve every one.
 *
 * Nothing is skipped quietly: rows it doesn't know, and figures it couldn't work out, are reported to the reviewer.
 */
export const STATEMENTS_VERSION = "fin-statements.v1";

const BALANCE = {
  fixedAssets: "Fixed assets and capitalised development",
  stock: "Hardware stock",
  receivables: "Trade and other receivables",
  cash: "Cash",
  payables: "Trade payables and accruals",
  deferredIncome: "Deferred income",
  taxPayable: "Corporation tax payable",
  bankLoan: "Bank loan",
} as const;
const NET_ASSETS = "Net assets";

const CASH_FLOW = {
  ebitda: "EBITDA",
  receivables: "Increase in receivables",
  stock: "Increase in hardware stock",
  payables: "Increase in payables",
  deferredIncome: "Increase in deferred income",
  taxPaid: "Corporation tax paid",
  development: "Capitalised development",
  capex: "Other capital expenditure",
  loanRepaid: "Bank loan repaid",
  interest: "Interest paid",
  dividends: "Dividends paid",
} as const;
const CHANGE = "Change in cash";
const OPENING = "Opening cash";
const CLOSING = "Closing cash";

const PROFIT_ITEMS = ["EBITDA", "Depreciation and amortisation", "Interest", "Corporation tax"];
const PROFIT = "Profit after tax";

type Statement = { rows: Map<string, Row>; periods: string[]; basis: string; value: (label: string, period: string) => number | null };

function readStatement(rows: Row[], sheet: string): Statement | null {
  const mine = rows.filter((r) => r.sheet === sheet);
  const header = mine.findIndex((r) => r.cells[0] === "Item");
  if (header < 0) return null;
  const periods = mine[header].cells.slice(1);
  if (periods.length === 0 || !periods.every((p) => /^FY\d{4}$/.test(p))) return null;
  const byLabel = new Map(mine.slice(header + 1).map((r) => [r.cells[0], r]));
  return {
    rows: byLabel,
    periods,
    basis: mine.slice(0, header).map((r) => r.cells.join(" ")).join(". "),
    value: (label, period) => {
      const at = periods.indexOf(period);
      return at < 0 ? null : num(byLabel.get(label)?.cells[1 + at]);
    },
  };
}

/** Is this workbook laid out as financial statements, rather than the A2IK financial data template? */
export function isFinancialStatements(chunks: Chunk[]): boolean {
  const has = (sheet: string) => chunks.some((c) => c.locator.startsWith(`${sheet}!`) && c.text.startsWith("Item | FY"));
  return has("Balance sheet") && has("Cash flow");
}

export function readFinancialStatements(chunks: Chunk[]): TemplateResult {
  const all = toRows(chunks);
  const balance = readStatement(all, "Balance sheet");
  const flow = readStatement(all, "Cash flow");
  const profit = readStatement(all, "EBITDA to profit");
  if (!balance || !flow) throw new TemplateNotRecognisedError();

  const facts: ProposedFact[] = [];
  const checks: TemplateResult["checks"] = [];
  const note = (topic: string, text: string) => checks.push({ topic, note: text, page: null });
  const check = (topic: string, what: string, ok: boolean) => note(topic, `${what}: ${ok ? "agrees" : "DOES NOT agree, review before approving"}`);

  /** All the values, or null if any is missing. */
  const values = <K extends string>(s: Statement, labels: Record<K, string>, period: string): Record<K, number> | null => {
    const out = {} as Record<K, number>;
    for (const key of Object.keys(labels) as K[]) {
      const v = s.value(labels[key], period);
      if (v === null) return null;
      out[key] = v;
    }
    return out;
  };
  const evidence = (s: Statement, labels: string[]) => labels.map((l) => s.rows.get(l)!).map((r) => ({ chunkId: r.chunk.id, quote: r.chunk.text }));

  const stated = (s: Statement, fieldKey: string, label: string, period: string, sign: 1 | -1 = 1) => {
    const v = s.value(label, period);
    if (v === null) return;
    const amount = v === 0 ? 0 : v * sign;
    facts.push({ fieldKey, valueText: gbpText(amount), valueNumber: amount, unit: "GBP", period, sourceType: auditStatus(period, s.basis), confidence: "HIGH", evidence: evidence(s, [label]) });
  };
  const calculated = (fieldKey: string, period: string, calc: Calculation, from: ReturnType<typeof evidence>) => {
    if (calc.value === null) return note(`${period} ${calc.metric}`, calc.note ?? "Couldn't be calculated.");
    facts.push({
      fieldKey,
      valueText: calc.unit === "%" ? `${calc.value}%` : gbpText(calc.value),
      valueNumber: calc.value,
      unit: calc.unit,
      period,
      sourceType: "CALCULATED",
      confidence: "HIGH",
      evidence: from,
      calculation: { ...calc, engine: ENGINE },
    });
  };

  // ---- Rows this code doesn't know: say so, because a total could be missing something. ----
  const known: [string, Statement | null, string[]][] = [
    ["Balance sheet", balance, [...Object.values(BALANCE), NET_ASSETS]],
    ["Cash flow", flow, [...Object.values(CASH_FLOW), CHANGE, OPENING, CLOSING]],
    ["EBITDA to profit", profit, [...PROFIT_ITEMS, PROFIT]],
  ];
  for (const [sheet, s, labels] of known) {
    for (const [label, row] of s?.rows ?? []) if (!labels.includes(label)) note("Row not recognised", `"${label}" (${row.chunk.locator}) on ${sheet} was not used. Check whether it belongs in working capital, cash or debt.`);
  }

  // ---- Balance sheet. Liabilities are negative in the workbook; facts hold them as positive amounts. ----
  for (const period of balance.periods) {
    const b = values(balance, BALANCE, period);
    const net = balance.value(NET_ASSETS, period);
    if (net !== null) {
      // Every row counts here, known or not: the sheet must add up as written.
      const sum = [...balance.rows.keys()].filter((l) => l !== NET_ASSETS).reduce((n, l) => n + (balance.value(l, period) ?? 0), 0);
      check(`${period} balance sheet`, "Rows add up to net assets", sum === net);
    }
    else note(`${period} balance sheet`, "Net assets is missing or empty, so the total was not checked.");
    stated(balance, "cash_balance", BALANCE.cash, period);
    stated(balance, "bank_loan", BALANCE.bankLoan, period, -1);
    stated(balance, "deferred_income", BALANCE.deferredIncome, period, -1);
    stated(balance, "net_assets", NET_ASSETS, period);
    if (!b) {
      note(`${period} working capital and net cash`, "A balance sheet row is missing or empty, so these were not calculated.");
      continue;
    }
    calculated("working_capital", period, workingCapital({ stock: b.stock, receivables: b.receivables, payables: -b.payables, deferredIncome: -b.deferredIncome }), evidence(balance, [BALANCE.stock, BALANCE.receivables, BALANCE.payables, BALANCE.deferredIncome]));
    calculated("net_cash", period, netCash(b.cash, -b.bankLoan), evidence(balance, [BALANCE.cash, BALANCE.bankLoan]));
  }

  // ---- Cash flow ----
  for (const period of flow.periods) {
    const f = values(flow, CASH_FLOW, period);
    const change = flow.value(CHANGE, period);
    const opening = flow.value(OPENING, period);
    const closing = flow.value(CLOSING, period);
    if (change !== null) {
      const sum = [...flow.rows.keys()].filter((l) => ![CHANGE, OPENING, CLOSING].includes(l)).reduce((n, l) => n + (flow.value(l, period) ?? 0), 0);
      check(`${period} cash flow`, "Rows add up to the change in cash", sum === change);
      if (opening !== null && closing !== null) check(`${period} cash flow`, "Opening cash + change = closing cash", opening + change === closing);
    }
    if (change === null || opening === null || closing === null) note(`${period} cash flow`, "Change in cash, opening cash or closing cash is missing or empty, so the totals were not fully checked.");
    const balanceCash = balance.value(BALANCE.cash, period);
    if (closing !== null && balanceCash !== null) check(`${period} cash`, "Closing cash in the cash flow = cash on the balance sheet", closing === balanceCash);

    const at = balance.periods.indexOf(period);
    const cashBefore = at > 0 ? balance.value(BALANCE.cash, balance.periods[at - 1]) : null;
    if (opening !== null && cashBefore !== null) check(`${period} cash`, "Opening cash in the cash flow = cash on the balance sheet a year earlier", opening === cashBefore);
    const now = values(balance, BALANCE, period);
    const before = at > 0 ? values(balance, BALANCE, balance.periods[at - 1]) : null;
    if (f && now && before) {
      // Liabilities are negative on the balance sheet, so "before - now" gives the cash effect for every line.
      const same = (["stock", "receivables", "payables", "deferredIncome"] as const).every((k) => f[k] === before[k] - now[k]);
      check(`${period} working capital`, "Movements in the cash flow = changes on the balance sheet", same);
    }

    const development = flow.value(CASH_FLOW.development, period);
    if (development !== null) stated(flow, "capitalised_development", CASH_FLOW.development, period, -1);
    if (!f) {
      note(`${period} cash conversion`, "A cash flow row is missing or empty, so this was not calculated.");
      continue;
    }
    const operatingRows = [CASH_FLOW.ebitda, CASH_FLOW.receivables, CASH_FLOW.stock, CASH_FLOW.payables, CASH_FLOW.deferredIncome];
    const spendingRows = [CASH_FLOW.development, CASH_FLOW.capex];
    const operating = operatingCash(f.ebitda, { receivables: f.receivables, stock: f.stock, payables: f.payables, deferredIncome: f.deferredIncome });
    const spending = investmentSpending(-f.development, -f.capex);
    const left = cashAfterSpending(operating.value!, spending.value!);
    calculated("operating_cash", period, operating, evidence(flow, operatingRows));
    calculated("investment_spending", period, spending, evidence(flow, spendingRows));
    calculated("cash_after_spending", period, left, evidence(flow, [...operatingRows, ...spendingRows]));
    calculated("cash_conversion_before_pct", period, cashConversionPct(operating.value!, f.ebitda, "Cash conversion before spending"), evidence(flow, operatingRows));
    calculated("cash_conversion_pct", period, cashConversionPct(left.value!, f.ebitda, "Cash conversion after spending"), evidence(flow, [...operatingRows, ...spendingRows]));
  }

  // ---- EBITDA to profit (optional sheet) ----
  for (const period of profit?.periods ?? []) {
    const after = profit!.value(PROFIT, period);
    const items = [...profit!.rows.keys()].filter((l) => l !== PROFIT).reduce((n, l) => n + (profit!.value(l, period) ?? 0), 0);
    if (after !== null) check(`${period} profit`, "Rows add up to profit after tax", items === after);
    else note(`${period} profit`, "Profit after tax is missing or empty, so the total was not checked.");
    const inFlow = flow.value(CASH_FLOW.ebitda, period);
    if (inFlow !== null) check(`${period} EBITDA`, "EBITDA is the same on the profit and cash flow sheets", profit!.value("EBITDA", period) === inFlow);
    stated(profit!, "profit_after_tax", PROFIT, period);
  }

  return { facts, checks };
}

/**
 * Compare EBITDA in the cash flow with reported EBITDA already read from other documents (the financial pack).
 * Returned as review notes; it changes nothing.
 */
export function compareEbitda(facts: ProposedFact[], reported: { period: string | null; value: number }[]): TemplateResult["checks"] {
  return facts
    .filter((f) => f.fieldKey === "operating_cash")
    .map((f) => {
      const mine = f.calculation!.inputs.ebitda;
      const others = reported.filter((r) => r.period === f.period).map((r) => r.value);
      const note = others.length === 0
        ? "Reported EBITDA hasn't been read from another document yet, so it couldn't be compared."
        : `EBITDA in the cash flow = reported EBITDA in other documents: ${others.every((v) => v === mine) ? "agrees" : "DOES NOT agree, review before approving"}`;
      return { topic: `${f.period} EBITDA`, note, page: null };
    });
}
