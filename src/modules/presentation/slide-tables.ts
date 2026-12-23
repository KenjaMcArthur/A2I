import type { SlideContent } from "./deck-data";

/**
 * Every slide as one plain table: the form the Excel and PDF exports share (decisions D-23, D-27). Table slides
 * keep their own columns; Gantt slides list their rows with start and end days (counted from Day 1); figure slides
 * list each value with its period and sources. Rows that aren't approved are marked so exports can show them as draft.
 */
export type PlainTable = { columns: string[]; widths: number[]; rows: { cells: string[]; approved: boolean }[]; notes: string[] };

export function slideTable(s: SlideContent): PlainTable {
  if (s.table) {
    return {
      columns: s.table.columns.map((c) => c || " "),
      widths: s.table.widths,
      rows: s.table.rows.map((r) => ({ cells: r.cells, approved: r.approved })),
      notes: s.table.footnote ? [s.table.footnote] : [],
    };
  }
  if (s.gantt) {
    return {
      columns: ["Ref", "Activity or initiative", "Workstream", "Start day", "End day"],
      widths: [1, 6, 2, 1.2, 1.2],
      rows: s.gantt.rows.map((r) => ({ cells: [r.ref, r.title, r.workstream, String(r.startDay + 1), String(r.endDay + 1)], approved: !s.isDraft })),
      notes: s.gantt.hidden ? [`${s.gantt.hidden} more not shown on the slide.`] : [],
    };
  }
  return {
    columns: ["Field", "Period", "Value", "Sources"],
    widths: [3, 1.5, 2, 5],
    rows: s.values.map((v) => ({ cells: [v.label, v.period ?? "", v.display, v.sources.join("; ")], approved: v.approved })),
    notes: [],
  };
}
