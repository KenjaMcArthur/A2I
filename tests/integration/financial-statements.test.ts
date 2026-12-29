import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { createAcquisition } from "@/modules/acquisitions/service";
import { uploadDocument } from "@/modules/documents/service";
import { runExtraction } from "@/modules/knowledge-base/extraction";
import { getFinancials } from "@/modules/knowledge-base/financials";
import { getProfile } from "@/modules/knowledge-base/profile";
import { approveFact } from "@/modules/knowledge-base/review";
import { buildDeckContent } from "@/modules/presentation/deck-data";
import { resetDatabase } from "../support/fixtures";

const docs = path.join(process.cwd(), "test-data/project-brij/synthetic-documents");
const STATEMENTS = "06-balance-sheet-and-cash-flow.xlsx";
const PACK = "05-three-year-financial-pack.xlsx";

let users: Awaited<ReturnType<typeof resetDatabase>>;
let acquisitionId: string;

beforeEach(async () => {
  users = await resetDatabase();
  acquisitionId = (await createAcquisition(users.im.id, { codeName: "Project Accounts", sector: "Retail Software", country: "GB", currency: "GBP" })).id;
});
afterAll(async () => {
  await db.$disconnect();
});

async function read(file: string, change?: (wb: ExcelJS.Workbook) => void) {
  let data = new Uint8Array(readFileSync(path.join(docs, file)));
  if (change) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(data) as unknown as ArrayBuffer);
    change(wb);
    data = new Uint8Array(await wb.xlsx.writeBuffer());
  }
  const { version } = await uploadDocument(users.im.id, acquisitionId, { title: file, fileName: file, data });
  const result = await runExtraction(users.im.id, acquisitionId, version.id);
  const run = await db.extractionRun.findUniqueOrThrow({ where: { id: result.runId } });
  return { version, result, notes: (run.aiNotedGaps as { topic: string; note: string }[]).map((n) => `${n.topic}: ${n.note}`) };
}
const rowOf = (ws: ExcelJS.Worksheet, label: string) => {
  let found = 0;
  ws.eachRow((r, n) => { if (r.getCell(1).value === label) found = n; });
  return ws.getRow(found);
};
const factCount = (fieldKey: string, period?: string) => db.fact.count({ where: { acquisitionId, fieldKey, period } });
async function approveAll(where: object = {}) {
  for (const f of await db.fact.findMany({ where: { acquisitionId, status: "PROPOSED", ...where } })) await approveFact(users.im.id, acquisitionId, f.id);
}

describe("balance sheet and cash flow workbook (read by code, no AI)", () => {
  it("proposes facts only, keeps the formula, and cites every row a calculation used", async () => {
    const { result } = await read(STATEMENTS);
    expect(result).toMatchObject({ created: 32, unverified: 0, dropped: 0 });
    expect(await db.fact.count({ where: { acquisitionId, status: { not: "PROPOSED" } } })).toBe(0);
    const wc = await db.fact.findFirstOrThrow({ where: { acquisitionId, fieldKey: "working_capital", period: "FY2026" }, include: { evidence: { include: { chunk: true } } } });
    expect(wc.sourceType).toBe("CALCULATED");
    expect(wc.calculation).toMatchObject({ formula: "stock + receivables - payables - deferred income", inputs: { stock: 205_000, receivables: 1_185_000, payables: 760_000, deferredIncome: 1_520_000 } });
    expect(wc.evidence.map((e) => e.chunk.text.split(" | ")[0]).sort()).toEqual(["Deferred income", "Hardware stock", "Trade and other receivables", "Trade payables and accruals"]);
  });

  it.each([
    ["a balance sheet row", "Balance sheet", "Deferred income", 4, "FY2026 balance sheet: Rows add up"],
    ["closing cash", "Cash flow", "Closing cash", 3, "FY2026 cash: Closing cash"],
    ["a working capital movement", "Cash flow", "Increase in receivables", 3, "FY2026 working capital: Movements"],
    ["profit after tax", "EBITDA to profit", "Profit after tax", 3, "FY2026 profit: Rows add up"],
  ])("reports it when %s is wrong", async (_, sheet, label, column, expected) => {
    const { notes } = await read(STATEMENTS, (wb) => {
      const cell = rowOf(wb.getWorksheet(sheet)!, label).getCell(column as number);
      cell.value = Number(cell.result ?? cell.value) + 1_000; // totals are formulas
    });
    expect(notes.filter((n) => n.includes("DOES NOT agree")).join("\n")).toContain(expected);
    expect((await getFinancials(users.im.id, acquisitionId)).checks[0].items.some((c) => !c.ok)).toBe(true);
  });

  it("says when EBITDA differs from the financial pack, whichever is read first", async () => {
    await read(STATEMENTS, (wb) => { rowOf(wb.getWorksheet("Cash flow")!, "EBITDA").getCell(3).value = 1_200_000; });
    await read(PACK);
    const { reportedCheck } = await getFinancials(users.im.id, acquisitionId);
    expect(reportedCheck.map((c) => [c.topic, c.ok])).toEqual([["FY2025 EBITDA", true], ["FY2026 EBITDA", false]]);
  });

  it("doesn't calculate from a missing row, and says so; an unknown row is reported", async () => {
    const { notes } = await read(STATEMENTS, (wb) => {
      rowOf(wb.getWorksheet("Balance sheet")!, "Deferred income").getCell(1).value = "Contract liabilities";
      rowOf(wb.getWorksheet("Cash flow")!, "Other capital expenditure").getCell(3).value = null;
    });
    expect(await factCount("working_capital")).toBe(0);
    expect([await factCount("cash_conversion_pct", "FY2025"), await factCount("cash_conversion_pct", "FY2026")]).toEqual([1, 0]);
    expect(notes.join("\n")).toContain('Row not recognised: "Contract liabilities"');
    expect(notes.join("\n")).toContain("FY2026 cash conversion: A cash flow row is missing or empty");
  });

  it("says a total wasn't checked when it is empty, instead of staying quiet", async () => {
    const { notes } = await read(STATEMENTS, (wb) => {
      rowOf(wb.getWorksheet("Balance sheet")!, "Net assets").getCell(4).value = null;
      rowOf(wb.getWorksheet("Cash flow")!, "Closing cash").getCell(3).value = null;
      rowOf(wb.getWorksheet("EBITDA to profit")!, "Profit after tax").getCell(3).value = null;
    });
    expect(notes.filter((n) => /not (fully )?checked/.test(n)).map((n) => n.split(":")[0])).toEqual(["FY2026 balance sheet", "FY2026 cash flow", "FY2026 profit"]);
  });

  it("treats a zero as a figure, not as missing", async () => {
    await read(STATEMENTS, (wb) => { rowOf(wb.getWorksheet("Balance sheet")!, "Bank loan").getCell(4).value = 0; });
    const facts = await db.fact.findMany({ where: { acquisitionId, period: "FY2026", fieldKey: { in: ["bank_loan", "net_cash"] } } });
    expect(Object.fromEntries(facts.map((f) => [f.fieldKey, Number(f.valueNumber)]))).toEqual({ bank_loan: 0, net_cash: 870_400 });
  });

  it("hides the figures and checks from someone who can't see the document", async () => {
    const { version } = await read(STATEMENTS);
    await db.document.update({ where: { id: version.documentId }, data: { confidentiality: "RESTRICTED" } });
    await db.acquisitionMember.create({ data: { acquisitionId, userId: users.outsider.id, role: "FUNCTIONAL_LEAD" } });
    expect(await getFinancials(users.outsider.id, acquisitionId)).toMatchObject({ groups: [], checks: [], notes: [], reportedCheck: [] });
    expect((await getFinancials(users.im.id, acquisitionId)).groups.length).toBeGreaterThan(0);
  });

  it("refuses someone who isn't a member", async () => {
    await expect(getFinancials(users.outsider.id, acquisitionId)).rejects.toThrow("not found");
  });
});

describe("slide 5 with the fuller financial picture", () => {
  const slide = async () => buildDeckContent(await getProfile(users.im.id, acquisitionId)).find((s) => s.number === 5)!;
  const labels = (s: Awaited<ReturnType<typeof slide>>) => [...new Set(s.values.map((v) => v.fieldKey))];

  it("adds a row only once it is approved, and never turns the slide into a draft", async () => {
    await read(PACK);
    await read(STATEMENTS);
    await approveAll({ fieldKey: { in: ["revenue", "revenue_growth_pct", "gross_profit", "ebitda", "ebitda_margin_pct"] } });
    const before = await slide();
    expect(before.isDraft).toBe(false);
    expect(labels(before)).toHaveLength(5);

    await approveAll({ fieldKey: "cash_conversion_pct" });
    await approveAll({ fieldKey: "net_cash", period: "FY2026" });
    const after = await slide();
    expect(after.isDraft).toBe(false);
    expect(after.title).toBe(before.title);
    const shown = (key: string) => after.values.filter((v) => v.fieldKey === key).map((v) => v.display);
    expect(shown("cash_conversion_pct")).toEqual(["n/a", "64%", "53%"]);
    expect(shown("net_cash")).toEqual(["Not approved", "Not approved", "£630,400"]);
    expect(labels(after)).not.toContain("working_capital");
  });

  it("never mixes two years in the title: without this year's growth it falls back", async () => {
    await read(PACK);
    await approveAll({ fieldKey: { in: ["revenue", "ebitda", "ebitda_margin_pct"] } });
    await approveAll({ fieldKey: "revenue_growth_pct", period: "FY2025" });
    expect((await slide()).title).toBe("Financial performance");
  });

  it("the Financials tab works out its notes from approved figures only", async () => {
    await read(PACK);
    await read(STATEMENTS);
    expect((await getFinancials(users.im.id, acquisitionId)).notes).toEqual([]);
    await approveAll({ period: "FY2026" });
    expect((await getFinancials(users.im.id, acquisitionId)).notes.map((n) => n.text)).toEqual([
      "Reported EBITDA would be £728,000 if development spending were charged as a cost. For information only: nothing has been adjusted.",
      "Working capital without deferred income would be £630,000.",
    ]);
  });
});
