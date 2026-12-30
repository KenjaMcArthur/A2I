import { COLOURS } from "./colours";
import ExcelJS from "exceljs";
import type { GanttContent } from "./integration-slides";
import type { StudioSlide } from "./studio";

/**
 * The Excel export (decision D-23): a Contents sheet, then one sheet per exported slide with the same rows the
 * slide shows. Values are the slide's own text, so the workbook always matches the deck. Gantt slides also get
 * weekly bars (milestone 8).
 */
type Info = { codeName: string; generatedAt: Date; generatedBy: string; versionLabel: string };

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${COLOURS.primary}` } };
const DRAFT_FONT: Partial<ExcelJS.Font> = { italic: true, color: { argb: `FF${COLOURS.warning}` } };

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
    ganttRows(sheet, s.gantt);
  } else {
    headerRow(sheet, ["Field", "Period", "Value", "Sources"]);
    for (const v of s.values) {
      const row = sheet.addRow([v.label, v.period ?? "", v.display, v.sources.join("; ")]);
      if (!v.approved) row.font = DRAFT_FONT;
    }
  }
}

/**
 * A Gantt sheet (decision D-27): the rows with their days, then one narrow column per week with the weeks each row
 * runs in shaded, so the chart can be read and filtered in Excel. Days are shown counted from Day 1, as on the slide.
 */
export const WEEK_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${COLOURS.info}` } };
const FIXED_COLUMNS = 5;

function ganttRows(sheet: ExcelJS.Worksheet, g: GanttContent) {
  const weeks: number[] = [];
  for (let d = g.fromDay; d <= g.toDay; d += 7) weeks.push(d);
  headerRow(sheet, ["Ref", "Activity or initiative", "Workstream", "Start day", "End day", ...weeks.map((d) => `Day ${d + 1}`)]);
  for (const r of g.rows) {
    const row = sheet.addRow([r.ref, r.title, r.workstream, r.startDay + 1, r.endDay + 1]);
    weeks.forEach((d, i) => {
      if (r.startDay <= d + 6 && r.endDay >= d) row.getCell(FIXED_COLUMNS + 1 + i).fill = WEEK_FILL;
    });
  }
  if (g.hidden) sheet.addRow([`${g.hidden} more not shown on the slide.`]).font = { italic: true };
  if (g.phases.length) sheet.addRow([`Phases: ${g.phases.map((p) => `${p.label} (Day ${p.from + 1} to ${p.to + 1})`).join("; ")}`]).font = { italic: true };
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
    sheet.columns.forEach((c, i) => (c.width = s.gantt && i >= FIXED_COLUMNS ? 7 : 30));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
