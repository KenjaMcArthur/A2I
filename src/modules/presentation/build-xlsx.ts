import ExcelJS from "exceljs";
import type { StudioSlide } from "./studio";

/**
 * The Excel export (decision D-23): a Contents sheet, then one sheet per exported slide with the same rows the
 * slide shows. Values are the slide's own text, so the workbook always matches the deck.
 */
type Info = { codeName: string; generatedAt: Date; generatedBy: string; versionLabel: string };

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF077B78" } };
const DRAFT_FONT: Partial<ExcelJS.Font> = { italic: true, color: { argb: "FFB45309" } };

function headerRow(sheet: ExcelJS.Worksheet, cells: string[]) {
  const row = sheet.addRow(cells);
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.eachCell((c) => (c.fill = HEADER_FILL));
}

function slideRows(sheet: ExcelJS.Worksheet, s: StudioSlide) {
  if (s.table) {
    headerRow(sheet, s.table.columns.map((c) => c || " "));
    for (const r of s.table.rows) {
      const row = sheet.addRow(r.cells);
      if (!r.approved) row.font = DRAFT_FONT;
    }
    if (s.table.footnote) {
      sheet.addRow([]);
      sheet.addRow([s.table.footnote]).font = { italic: true };
    }
  } else if (s.gantt) {
    headerRow(sheet, ["Ref", "Activity or initiative", "Workstream", "Start day", "End day"]);
    for (const r of s.gantt.rows) sheet.addRow([r.ref, r.title, r.workstream, r.startDay + 1, r.endDay + 1]);
    if (s.gantt.hidden) sheet.addRow([`${s.gantt.hidden} more not shown on the slide.`]).font = { italic: true };
  } else {
    headerRow(sheet, ["Field", "Period", "Value", "Sources"]);
    for (const v of s.values) {
      const row = sheet.addRow([v.label, v.period ?? "", v.display, v.sources.join("; ")]);
      if (!v.approved) row.font = DRAFT_FONT;
    }
  }
}

export async function buildXlsx(slides: StudioSlide[], info: Info): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "A2IK proof of concept";
  wb.created = info.generatedAt;

  const contents = wb.addWorksheet("Contents");
  contents.addRow([`${info.codeName}: executive deck tables (synthetic data, approved records only)`]).font = { bold: true, size: 13 };
  contents.addRow([`${info.versionLabel} · Generated ${info.generatedAt.toISOString().slice(0, 10)} by ${info.generatedBy}`]);
  contents.addRow([]);
  headerRow(contents, ["Slide", "Title", "Status", "Sheet"]);
  for (const s of slides) contents.addRow([s.number, s.title, s.isDraft ? "Draft: data pending" : "All approved", `Slide ${s.number}`]);
  contents.columns.forEach((c, i) => (c.width = [8, 80, 20, 12][i]));

  for (const s of slides) {
    const sheet = wb.addWorksheet(`Slide ${s.number}`);
    sheet.addRow([s.title]).font = { bold: true, size: 12 };
    if (s.isDraft) sheet.addRow(["Draft: data pending"]).font = DRAFT_FONT;
    sheet.addRow([]);
    slideRows(sheet, s);
    sheet.columns.forEach((c) => (c.width = 30));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
