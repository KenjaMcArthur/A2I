import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildPdf } from "@/modules/presentation/build-pdf";
import { buildXlsx, WEEK_FILL } from "@/modules/presentation/build-xlsx";
import type { StudioSlide } from "@/modules/presentation/studio";
import { parsePdfPages } from "@/modules/documents/parse";

/** The PDF export and the Gantt sheets in Excel (milestone 8 part 2, decision D-27). */
const base = {
  values: [], periods: [], codeTitle: "", titleEditedBy: null, wordsBy: null, included: true, problems: [], changedFigures: [], typed: { title: null, takeaway: null, notes: null, comments: [] },
} satisfies Partial<StudioSlide>;
const tableSlide: StudioSlide = {
  ...base, number: 24, key: "investment", layout: "table", title: "£150,000 total investment → £60,000 a year", isDraft: false,
  table: { columns: ["", "Amount"], widths: [8, 4], rows: [{ cells: ["Total investment", "£150,000"], approved: true }, { cells: ["Contingency ≥ 10%", "£15,000"], approved: false }], footnote: "Totals worked out by code." },
};
const ganttSlide: StudioSlide = {
  ...base, number: 16, key: "gantt", layout: "gantt", title: "100-day roadmap", isDraft: true,
  gantt: { fromDay: 0, toDay: 27, phases: [{ label: "Stabilise", from: 0, to: 13 }], hidden: 2, rows: [
    { ref: "A001", title: "Day 1 announcement", workstream: "WS12", startDay: 0, endDay: 0, priority: "HIGH" },
    { ref: "A002", title: "Move finance onto group reporting", workstream: "WS02", startDay: 8, endDay: 20, priority: "MEDIUM" },
  ] },
};
const info = { codeName: "Project Atlas", generatedAt: new Date("2027-01-04T10:00:00Z"), generatedBy: "Alex Morgan", versionLabel: "Not an approved version" };

describe("Gantt sheets in Excel", () => {
  it("shades the weeks each row runs in, with days counted from Day 1", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildXlsx([ganttSlide], info)) as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet("Slide 16")!;
    const header = sheet.getRow(4); // title, "Draft: data pending", blank row, then the header
    expect([6, 7, 8, 9].map((c) => header.getCell(c).value)).toEqual(["Day 1", "Day 8", "Day 15", "Day 22"]);
    const shaded = (r: number) => [6, 7, 8, 9].map((c) => (sheet.getRow(r).getCell(c).fill as ExcelJS.FillPattern | undefined)?.fgColor?.argb === (WEEK_FILL as ExcelJS.FillPattern).fgColor!.argb);
    expect(sheet.getRow(5).getCell(1).value).toBe("A001");
    expect(shaded(5)).toEqual([true, false, false, false]); // Day 1 only
    expect(shaded(6)).toEqual([false, true, true, false]); // Days 9 to 21
    expect(sheet.getRow(7).getCell(1).value).toBe("2 more not shown on the slide.");
    expect(sheet.getRow(8).getCell(1).value).toBe("Phases: Stabilise (Day 1 to 14)");
  });
});

describe("tables-only PDF", () => {
  it("has a contents page and one page per slide, with the same text as the deck and draft rows marked", async () => {
    const pages = await parsePdfPages(await buildPdf([tableSlide, ganttSlide], info));
    expect(pages).toHaveLength(3);
    expect(pages[0]).toContain("Project Atlas: executive deck tables");
    expect(pages[0]).toContain("Not an approved version");
    expect(pages[0]).toContain("Draft: data pending");
    expect(pages[1]).toContain("£150,000 total investment -> £60,000 a year"); // characters the PDF font lacks are spelled out
    expect(pages[1]).toContain("Contingency >= 10%");
    expect(pages[1]).toContain("Totals worked out by code.");
    expect(pages[2]).toContain("Move finance onto group reporting");
    expect(pages[2]).toContain("2 more not shown on the slide.");
    expect(pages[2]).toContain("page 3 of 3");
  });

  it("starts a new page and repeats the header when a table is long", async () => {
    const rows = Array.from({ length: 80 }, (_, i) => ({ cells: [`Row ${i + 1}`, `£${i},000`], approved: true }));
    const pages = await parsePdfPages(await buildPdf([{ ...tableSlide, table: { ...tableSlide.table!, columns: ["Item", "Amount"], rows } }], info));
    expect(pages.length).toBeGreaterThan(2);
    expect(pages.at(-1)).toContain("Row 80");
    expect(pages.at(-1)).toContain("Item");
  });
});
