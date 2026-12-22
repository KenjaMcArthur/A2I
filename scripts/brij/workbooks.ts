/**
 * The five Project Brij workbooks. Only 05 follows the A2IK financial template, so only 05 is read by code.
 * The others hold supporting detail for people to check, with live formulas for totals and ratios.
 */
import ExcelJS from "exceljs";
import { ACTUAL_EBITDA, ACTUAL_REVENUE, BALANCE, BELOW_EBITDA, BUDGET_EBITDA, BUDGET_REVENUE, CASH_FLOW, EQUITY, MONTHS, PNL, YEARS, type Customer } from "./figures";

type Cell = string | number | null | { formula: string; result: number };
const COMPANY = "Tarnbrook Retail Systems Ltd (fictional, synthetic test data)";
const MONEY = "#,##0;(#,##0);-";
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function newWorkbook() {
  const wb = new ExcelJS.Workbook();
  wb.creator = "A2IK synthetic test data generator";
  wb.created = wb.modified = new Date("2026-12-01T00:00:00Z");
  return wb;
}

const headerRow = (ws: ExcelJS.Worksheet, row: number) => {
  ws.getRow(row).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF14304F" } };
    c.alignment = { wrapText: true, vertical: "middle" };
  });
  ws.views = [{ state: "frozen", ySplit: row }];
};
const boldRow = (ws: ExcelJS.Worksheet, row: number) => {
  ws.getRow(row).font = { bold: true };
  ws.getRow(row).eachCell((c) => (c.border = { top: { style: "thin" } }));
};

/** A sheet with a title, a note, a blue header row and data starting at row 5. */
function sheet(wb: ExcelJS.Workbook, name: string, title: string, note: string, header: string[], rows: Cell[][], widths: number[]) {
  const ws = wb.addWorksheet(name);
  ws.addRow([title]).font = { bold: true, size: 14 };
  ws.addRow([`${COMPANY}. ${note}`]).font = { italic: true, color: { argb: "FF51647A" } };
  ws.addRow([]);
  ws.addRow(header);
  headerRow(ws, 4);
  rows.forEach((r) => ws.addRow(r).eachCell((c) => {
    if (typeof c.value !== "string") c.numFmt = MONEY;
  }));
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  return ws;
}

export async function financialPack(customers: Customer[]) {
  const wb = newWorkbook();
  const start = (ws: ExcelJS.Worksheet, title: string) => {
    ws.addRow(["A2IK financial data template", "fin-template.v1"]);
    ws.addRow(["Company", COMPANY]);
    ws.addRow(["Basis", "Management accounts, unaudited for FY2026. Statutory audits are complete for earlier years"]);
    ws.addRow(["Currency", "GBP"]);
    ws.addRow([title]).font = { bold: true };
  };
  const p = wb.addWorksheet("P&L");
  start(p, "Income statement, years ended 30 June");
  p.addRow(["Key", "Line item", ...YEARS]);
  headerRow(p, 6);
  PNL.forEach((r) => {
    const row = p.addRow(r);
    [3, 4, 5].forEach((c) => (row.getCell(c).numFmt = MONEY));
    if (["revenue", "gross_profit", "ebitda"].includes(r[0])) boldRow(p, row.number);
  });
  [30, 60, 14, 14, 14].forEach((w, i) => (p.getColumn(i + 1).width = w));

  const c = wb.addWorksheet("Customers");
  start(c, "Annual recurring revenue by customer");
  c.addRow(["Customer ID", "Segment", "ARR 30 June 2025", "ARR 30 June 2026"]);
  headerRow(c, 6);
  customers.forEach((r) => c.addRow([r.customerId, r.segment, r.arrStart, r.arrEnd]));
  c.addRow(["Total", "", sum(customers.map((r) => r.arrStart)), sum(customers.map((r) => r.arrEnd))]);
  boldRow(c, c.rowCount);
  [3, 4].forEach((n) => (c.getColumn(n).numFmt = MONEY));
  [30, 22, 20, 20].forEach((w, i) => (c.getColumn(i + 1).width = w));
  return wb;
}

export async function balanceAndCash() {
  const wb = newWorkbook();
  const totals = ["B", "C", "D"].map((col, i) => ({ formula: `SUM(${col}5:${col}12)`, result: EQUITY[i] }));
  const b = sheet(wb, "Balance sheet", "Balance sheet at 30 June", "GBP. FY2026 is unaudited. Liabilities are shown in brackets.", ["Item", ...YEARS], [...BALANCE, ["Net assets", ...totals]], [44, 15, 15, 15]);
  boldRow(b, 13);

  const net = [1, 2].map((i) => sum(CASH_FLOW.map((r) => r[i] as number)));
  const opening = [BALANCE[3][1], BALANCE[3][2]];
  const cf = sheet(wb, "Cash flow", "Cash flow, years ended 30 June", "GBP. FY2026 is unaudited.", ["Item", "FY2025", "FY2026"], [
    ...CASH_FLOW,
    ["Change in cash", { formula: "SUM(B5:B15)", result: net[0] }, { formula: "SUM(C5:C15)", result: net[1] }],
    ["Opening cash", opening[0], { formula: "B18", result: opening[1] }],
    ["Closing cash", { formula: "B16+B17", result: opening[0] + net[0] }, { formula: "C16+C17", result: opening[1] + net[1] }],
  ], [44, 15, 15]);
  boldRow(cf, 16);
  boldRow(cf, 18);

  const ebitda = [972_400, 1_148_000];
  const profit = ebitda.map((e, i) => e - BELOW_EBITDA.da[i] - BELOW_EBITDA.interest[i] - BELOW_EBITDA.tax[i]);
  const pr = sheet(wb, "EBITDA to profit", "From EBITDA to profit after tax", "GBP. FY2026 is unaudited.", ["Item", "FY2025", "FY2026"], [
    ["EBITDA", ...ebitda],
    ["Depreciation and amortisation", ...BELOW_EBITDA.da.map((x) => -x)],
    ["Interest", ...BELOW_EBITDA.interest.map((x) => -x)],
    ["Corporation tax", ...BELOW_EBITDA.tax.map((x) => -x)],
    ["Profit after tax", { formula: "SUM(B5:B8)", result: profit[0] }, { formula: "SUM(C5:C8)", result: profit[1] }],
  ], [44, 15, 15]);
  boldRow(pr, 9);
  return wb;
}

export async function managementAccounts() {
  const wb = newWorkbook();
  const rows = MONTHS.map((m, i): Cell[] => {
    const r = 5 + i;
    const has = i < ACTUAL_REVENUE.length;
    return [m, BUDGET_REVENUE[i], has ? ACTUAL_REVENUE[i] : null, has ? { formula: `C${r}-B${r}`, result: ACTUAL_REVENUE[i] - BUDGET_REVENUE[i] } : null, BUDGET_EBITDA[i], has ? ACTUAL_EBITDA[i] : null, has ? { formula: `F${r}-E${r}`, result: ACTUAL_EBITDA[i] - BUDGET_EBITDA[i] } : null];
  });
  const first5 = (xs: number[]) => sum(xs.slice(0, 5));
  const ytd: Cell[] = ["Five months to November", ...(["B", "C", "D", "E", "F", "G"].map((col, i) => ({ formula: `SUM(${col}5:${col}9)`, result: [first5(BUDGET_REVENUE), sum(ACTUAL_REVENUE), sum(ACTUAL_REVENUE) - first5(BUDGET_REVENUE), first5(BUDGET_EBITDA), sum(ACTUAL_EBITDA), sum(ACTUAL_EBITDA) - first5(BUDGET_EBITDA)][i] })))];
  const full: Cell[] = ["Full-year budget", { formula: "SUM(B5:B16)", result: sum(BUDGET_REVENUE) }, null, null, { formula: "SUM(E5:E16)", result: sum(BUDGET_EBITDA) }, null, null];
  const ws = sheet(wb, "Budget and actual", "FY2027 budget and management accounts", "GBP, unaudited. No revised forecast exists.", ["Month", "Revenue budget", "Revenue actual", "Revenue difference", "EBITDA budget", "EBITDA actual", "EBITDA difference"], [...rows, ytd, full], [28, 16, 16, 18, 16, 16, 18]);
  boldRow(ws, 17);
  boldRow(ws, 18);
  return wb;
}

export async function customerSchedule(customers: Customer[]) {
  const wb = newWorkbook();
  const live = customers.filter((c) => c.arrEnd > 0);
  const list = customers.map((c): Cell[] => [c.customerId, c.name || "Name withheld", c.segment, c.platform, c.arrStart, c.arrEnd, c.arrStart === 0 ? "New" : c.arrEnd === 0 ? "Left" : c.arrEnd > c.arrStart ? "Increased" : c.arrEnd < c.arrStart ? "Reduced" : "No change"]);
  const last = 4 + list.length;
  const range = (col: string) => `'All customers'!$${col}$5:$${col}$${last}`;

  const existing = customers.filter((c) => c.arrStart > 0);
  const opening = sum(existing.map((c) => c.arrStart));
  const lost = sum(existing.filter((c) => c.arrEnd === 0).map((c) => c.arrStart));
  const cut = sum(existing.filter((c) => c.arrEnd > 0 && c.arrEnd < c.arrStart).map((c) => c.arrStart - c.arrEnd));
  const up = sum(existing.filter((c) => c.arrEnd > c.arrStart).map((c) => c.arrEnd - c.arrStart));
  const won = sum(customers.filter((c) => c.arrStart === 0).map((c) => c.arrEnd));
  const move = (status: string, sign: number, value: number) => ({ formula: `${sign < 0 ? "-" : ""}ABS(SUMIF(${range("G")},"${status}",${range("F")})-SUMIF(${range("G")},"${status}",${range("E")}))`, result: sign * value });
  const m = sheet(wb, "ARR movement", "Annual recurring revenue movement, FY2026", "GBP. Worked out from the All customers sheet.", ["Item", "Amount"], [
    ["ARR at 30 June 2025", { formula: `SUM(${range("E")})`, result: opening }],
    ["Customers that left", move("Left", -1, lost)],
    ["Reductions", move("Reduced", -1, cut)],
    ["Increases", move("Increased", 1, up)],
    ["New customers", move("New", 1, won)],
    ["ARR at 30 June 2026", { formula: "SUM(B5:B9)", result: opening - lost - cut + up + won }],
    ["Gross revenue retention", { formula: "(B5+B6+B7)/B5", result: (opening - lost - cut) / opening }],
    ["Net revenue retention", { formula: "(B5+B6+B7+B8)/B5", result: (opening - lost - cut + up) / opening }],
  ], [36, 18]);
  boldRow(m, 10);
  [11, 12].forEach((r) => (m.getCell(`B${r}`).numFmt = "0.0%"));

  const group = (name: string, title: string, col: string, keys: string[], pick: (c: Customer) => string) => {
    const g = sheet(wb, name, title, "GBP, at 30 June 2026.", ["Group", "Customers", "ARR"], [
      ...keys.map((k): Cell[] => {
        const mine = live.filter((c) => pick(c) === k);
        return [k, { formula: `COUNTIFS(${range(col)},"${k}",${range("F")},">0")`, result: mine.length }, { formula: `SUMIF(${range(col)},"${k}",${range("F")})`, result: sum(mine.map((c) => c.arrEnd)) }];
      }),
      ["Total", { formula: `SUM(B5:B${4 + keys.length})`, result: live.length }, { formula: `SUM(C5:C${4 + keys.length})`, result: sum(live.map((c) => c.arrEnd)) }],
    ], [24, 14, 16]);
    boldRow(g, 5 + keys.length);
  };
  group("By platform", "Customers by platform", "D", ["Cloud", "Classic"], (c) => c.platform);
  group("By segment", "Customers by segment", "C", ["Group", "Multi-site", "Independent"], (c) => c.segment);
  sheet(wb, "Leavers", "Why customers left in FY2026", "Main reason recorded by the support team.", ["Reason", "Customers"], [["Store or business closed", 17], ["Moved to a competitor", 12], ["Price", 11], ["Missing product features", 6], ["Total", { formula: "SUM(B5:B8)", result: 46 }]], [32, 14]);
  sheet(wb, "All customers", "Customer schedule", "GBP. Only the largest accounts are named.", ["Customer ID", "Name", "Segment", "Platform", "ARR 30 June 2025", "ARR 30 June 2026", "Change"], list, [14, 32, 16, 12, 18, 18, 14]);
  return wb;
}

export async function supplierRegister() {
  const wb = newWorkbook();
  const s = sheet(wb, "Suppliers", "Supplier register", "GBP a year, FY2026. All suppliers except Microsoft are fictional.", ["Supplier", "What it provides", "Annual cost", "Contract ends", "Notice", "Change of control", "Importance", "Notes"], [
    ["Microsoft Azure", "Cloud hosting, UK South region", 418_000, "Rolling", "30 days", "No restriction", "Critical", "Pay as you go; no committed-spend discount"],
    ["Norvane Till Hardware", "Tills and receipt printers", 510_000, "31 Mar 2027", "90 days", "No restriction", "High", "Contract ends on the target completion date"],
    ["Pellworth Scales", "Shop scales and label printers", 210_000, "31 Dec 2027", "60 days", "No restriction", "High", "Only approved scale supplier"],
    ["Orchard Vale Data", "Ingredient and barcode data", 96_000, "30 Sep 2027", "90 days", "Consent needed", "Critical", "LarderLabel depends on this data"],
    ["Signal Fern", "Text and email messages", 42_000, "Rolling", "30 days", "No restriction", "Medium", null],
    ["Quillstone Support Desk", "Support ticket system", 76_000, "31 Jan 2027", "60 days", "Not stated", "High", "The notice date has passed; it may renew automatically"],
    ["Total", null, { formula: "SUM(C5:C10)", result: 1_352_000 }, null, null, null, null, null],
  ], [28, 34, 14, 16, 12, 20, 13, 52]);
  boldRow(s, 11);
  sheet(wb, "Income partner", "Partners that pay Tarnbrook", "GBP, FY2026.", ["Partner", "What it pays for", "Annual income", "Notice", "Change of control"], [["Castellan Payments Ltd", "Commission on card payments taken through LarderPOS", 492_000, "60 days", "May end the agreement"]], [28, 52, 16, 12, 26]);
  sheet(wb, "Software licences", "Software licences inside the products", "Prepared by the engineering team.", ["Component", "Used in", "Licence", "Status"], [
    ["Classic database engine", "Larder Classic", "Commercial, 250 store licences", "Supplier support ended in 2024"],
    ["Label layout library", "LarderLabel", "Commercial, unlimited", "Current"],
    ["Allergen engine", "LarderLabel", "No signed ownership document", "Needs assignment from Rowan Tate"],
    ["Open source components", "Larder Cloud", "Mixed", "No complete list exists"],
  ], [28, 20, 36, 40]);
  return wb;
}
