import PptxGenJS from "pptxgenjs";
import { drawShapeChart, sourcesSlides } from "./canva-slides";
import { COLOURS } from "./colours";
import { DECK_VERSION, DRAFT, type SlideContent, type SlideValue } from "./deck-data";

/**
 * Writes the executive deck as an editable PowerPoint file with PptxGenJS (MIT licence).
 * Text, tables and charts are native PowerPoint objects, so they can be edited after export.
 * Each slide's speaker notes list where every figure came from.
 */
const FONT = "Calibri";

/**
 * versionLabel: "Approved version 2" or "Not an approved version" (milestone 7 part 2).
 * ref: this copy's reference, printed in the footer and the file's properties so a returned deck can be recognised.
 */
type DeckInfo = { codeName: string; generatedAt: Date; generatedBy: string; versionLabel?: string; ref?: string };

function header(slide: PptxGenJS.Slide, content: SlideContent, info: DeckInfo) {
  slide.background = { color: "FFFFFF" };
  slide.addShape("rect", { x: 0, y: 0, w: 13.333, h: 1.15, fill: { color: COLOURS.bar } });
  slide.addText(`${info.codeName.toUpperCase()} · SLIDE ${content.number}`, {
    x: 0.5, y: 0.12, w: 9, h: 0.3, fontFace: FONT, fontSize: 10, color: COLOURS.highlight, bold: true, charSpacing: 2,
  });
  slide.addText(content.title, { x: 0.5, y: 0.38, w: 12.3, h: 0.65, fontFace: FONT, fontSize: 22, color: "FFFFFF", bold: true, fit: "shrink" });
  if (content.isDraft) {
    slide.addText(DRAFT.toUpperCase(), {
      x: 10.4, y: 0.12, w: 2.5, h: 0.3, fontFace: FONT, fontSize: 9, bold: true, color: COLOURS["warning-ink"], align: "center",
      fill: { color: COLOURS["warning-solid"] },
    });
  }
  slide.addText(
    `Synthetic data · Approved records only · ${DECK_VERSION}${info.versionLabel ? ` · ${info.versionLabel}` : ""} · Generated ${info.generatedAt.toISOString().slice(0, 10)} by ${info.generatedBy}${info.ref ? ` · ${info.ref}` : ""}`,
    { x: 0.5, y: 7.05, w: 12.3, h: 0.3, fontFace: FONT, fontSize: 8, color: COLOURS["ink-muted"] },
  );
}

function notes(values: SlideValue[]): string {
  return [
    "Sources (approved records only):",
    ...values.map((v) => {
      const where = v.approved && v.sources.length ? v.sources.join("; ") : "no approved record";
      const calc = v.calculation ? ` Calculated: ${v.calculation}.` : "";
      return `- ${v.label}${v.period ? ` (${v.period})` : ""}: ${v.display}. Source: ${where}.${calc}`;
    }),
  ].join("\n");
}

const valueColor = (v: SlideValue) => (v.approved ? COLOURS.ink : COLOURS.warning);

function factsSlide(slide: PptxGenJS.Slide, content: SlideContent) {
  const rows: PptxGenJS.TableRow[] = content.values.map((v) => [
    { text: v.label, options: { color: COLOURS["ink-muted"], fontSize: 12 } },
    { text: v.display, options: { color: valueColor(v), fontSize: 13, bold: v.approved, italic: !v.approved } },
  ]);
  slide.addTable(rows, {
    x: 0.5, y: 1.5, w: 12.3, colW: [3.6, 8.7], fontFace: FONT, border: { type: "solid", color: COLOURS.line, pt: 0.75 }, rowH: 0.48,
  });
}

function periodsSlide(slide: PptxGenJS.Slide, content: SlideContent, forCanva: boolean) {
  const periods = content.periods.length ? content.periods : ["Period"];
  const fields = [...new Set(content.values.map((v) => v.fieldKey))];
  const headerRow: PptxGenJS.TableRow = [
    { text: "", options: {} },
    ...periods.map((p) => ({ text: p, options: { bold: true, color: "FFFFFF", fill: { color: COLOURS.primary }, align: "right" as const } })),
  ];
  const body: PptxGenJS.TableRow[] = fields.map((k) => {
    const cells = content.values.filter((v) => v.fieldKey === k);
    return [
      { text: cells[0].label, options: { color: COLOURS["ink-muted"] } },
      ...periods.map((_, i) => {
        const v = cells[i] ?? cells[0];
        return { text: v.display, options: { color: valueColor(v), italic: !v.approved, align: "right" as const } };
      }),
    ];
  });
  slide.addTable([headerRow, ...body], {
    x: 0.5, y: 1.5, w: 6.4, fontFace: FONT, fontSize: 12, border: { type: "solid", color: COLOURS.line, pt: 0.75 }, rowH: 0.45,
  });

  // A native (editable) bar chart, drawn only from approved numbers. Canva can't import charts, so its version uses shapes.
  const chartFields = content.chart?.fields ?? [];
  const series = chartFields
    .map((k) => {
      const cells = content.values.filter((v) => v.fieldKey === k);
      if (cells.length === 0 || cells.some((v) => !v.approved || v.number === null)) return null;
      return { name: cells[0].label, cells };
    })
    .filter((s) => s !== null);
  const box = { x: 7.2, y: 1.5, w: 5.6, h: 4.8 };
  const colors = [COLOURS.primary, COLOURS["group-2"]];
  if (series.length && content.periods.length && forCanva) {
    const shapes = series.map((s, i) => ({ name: s.name, color: colors[i % colors.length], bars: s.cells.map((v) => ({ value: v.number as number, display: v.display })) }));
    drawShapeChart(slide, shapes, periods, box, { font: FONT, ink: COLOURS.ink, muted: COLOURS["ink-muted"] });
  } else if (series.length && content.periods.length) {
    slide.addChart("bar", series.map((s) => ({ name: s.name, labels: periods, values: s.cells.map((v) => v.number as number) })), {
      ...box, barDir: "col", barGrouping: "clustered", chartColors: colors,
      showLegend: true, legendPos: "b", legendFontFace: FONT, catAxisLabelFontFace: FONT, valAxisLabelFontFace: FONT,
      valAxisLabelFormatCode: "£#,##0,K", showTitle: true, title: "GBP, approved figures only", titleFontSize: 11, titleColor: COLOURS["ink-muted"],
    });
  } else {
    slide.addText(`Chart: ${DRAFT}`, { x: 7.2, y: 3.4, w: 5.6, h: 0.5, fontFace: FONT, fontSize: 14, italic: true, color: COLOURS.warning, align: "center" });
  }
}

/** Row height in inches: a heading and 16 rows end at 6.4, above the footnote at 6.6. */
const COMPACT_ROW_H = 0.29;

function tableSlide(slide: PptxGenJS.Slide, content: SlideContent) {
  const table = content.table!;
  const toneColor = { critical: COLOURS.critical, warning: COLOURS.warning, good: COLOURS.good } as const;
  const head: PptxGenJS.TableRow = table.columns.map((c) => ({ text: c, options: { bold: true, color: "FFFFFF", fill: { color: COLOURS.primary } } }));
  const body: PptxGenJS.TableRow[] = table.rows.map((r) =>
    r.cells.map((cell, i) => ({
      text: cell,
      options: {
        color: !r.approved ? COLOURS.warning : i === 0 && r.tone ? toneColor[r.tone] : COLOURS.ink,
        bold: i === 0 && r.approved,
        italic: !r.approved,
      },
    })),
  );
  slide.addTable([head, ...body], {
    x: 0.5, y: 1.45, w: 12.3, colW: table.widths, fontFace: FONT, fontSize: table.compact ? 10 : 11, valign: "middle",
    ...(table.compact ? { rowH: COMPACT_ROW_H, margin: [0.02, 0.1, 0.02, 0.1] } : {}),
    border: { type: "solid", color: COLOURS.line, pt: 0.75 }, autoPage: false,
  });
  if (table.footnote) {
    slide.addText(table.footnote, { x: 0.5, y: 6.6, w: 12.3, h: 0.4, fontFace: FONT, fontSize: 9, italic: true, color: COLOURS["ink-muted"] });
  }
}

/**
 * Slides 16 and 22: the 100-day plan and the six-month roadmap as a Gantt built from native shapes (rectangles and text), so every bar,
 * label and date can be moved or edited in PowerPoint. Critical activities are red, high are amber, others purple.
 */
function ganttSlide(slide: PptxGenJS.Slide, content: SlideContent) {
  const g = content.gantt!;
  const labelW = 4.4;
  const left = 0.5 + labelW;
  const width = 12.8 - left;
  const top = 1.45;
  const headH = 0.5;
  const rowH = Math.min(0.32, (6.45 - top - headH) / Math.max(1, g.rows.length));
  const span = g.toDay - g.fromDay + 1;
  const x = (day: number) => left + ((Math.min(g.toDay + 1, Math.max(g.fromDay, day)) - g.fromDay) / span) * width;
  const barColor: Record<string, string> = { CRITICAL: COLOURS.critical, HIGH: COLOURS["warning-solid"], NORMAL: COLOURS.info };

  // Phase bands across the top, with light gridlines down the chart.
  g.phases.forEach((p, i) => {
    const from = x(p.from);
    const to = x(p.to + 1);
    if (to - from < 0.05) return;
    slide.addShape("rect", { x: from, y: top, w: to - from, h: headH, fill: { color: i % 2 ? COLOURS.surface : COLOURS.tint }, line: { color: "FFFFFF", width: 1 } });
    if (to - from > 0.6) slide.addText(p.label, { x: from, y: top, w: to - from, h: headH, fontFace: FONT, fontSize: 9, bold: true, color: COLOURS.bar, align: "center", valign: "middle", fit: "shrink" });
    slide.addShape("line", { x: from, y: top + headH, w: 0, h: rowH * g.rows.length, line: { color: COLOURS.line, width: 0.75 } });
  });

  g.rows.forEach((r, i) => {
    const y = top + headH + i * rowH;
    slide.addText(`${r.ref}  ${r.title}`, { x: 0.5, y, w: labelW - 0.1, h: rowH, fontFace: FONT, fontSize: 8.5, color: COLOURS.ink, valign: "middle", fit: "shrink" });
    const from = x(r.startDay);
    const to = x(r.endDay + 1);
    slide.addShape("rect", { x: from, y: y + rowH * 0.2, w: Math.max(0.05, to - from), h: rowH * 0.6, fill: { color: barColor[r.priority] ?? COLOURS.info }, line: { color: "FFFFFF", width: 0.5 } });
  });

  // Day 1 (completion) marker.
  const day1 = x(0);
  slide.addShape("line", { x: day1, y: top, w: 0, h: headH + rowH * g.rows.length, line: { color: COLOURS.bar, width: 1.5, dashType: "dash" } });

  const legend = g.legend
    ? `${g.legend}${g.hidden ? ` ${g.hidden} more not drawn.` : ""}`
    : `Red = critical, amber = high, purple = normal priority. Dashed line = Day 1 (completion).${g.hidden ? ` ${g.hidden} lower-priority activities not drawn.` : ""}`;
  if (g.rows.length === 0) slide.addText(`${g.emptyLabel ?? "Activities"}: ${DRAFT}`, { x: left, y: 3.4, w: width, h: 0.5, fontFace: FONT, fontSize: 14, italic: true, color: COLOURS.warning, align: "center" });
  slide.addText(legend, { x: 0.5, y: 6.6, w: 12.3, h: 0.4, fontFace: FONT, fontSize: 9, italic: true, color: COLOURS["ink-muted"] });
}

function tilesSlide(slide: PptxGenJS.Slide, content: SlideContent) {
  content.values.forEach((v, i) => {
    const x = 0.5 + (i % 3) * 4.2;
    const y = 1.6 + Math.floor(i / 3) * 2.6;
    slide.addShape("roundRect", { x, y, w: 3.9, h: 2.2, fill: { color: COLOURS.surface }, line: { color: COLOURS.line }, rectRadius: 0.12 });
    slide.addText(v.label, { x: x + 0.25, y: y + 0.2, w: 3.4, h: 0.4, fontFace: FONT, fontSize: 12, color: COLOURS["ink-muted"] });
    slide.addText(v.display, {
      x: x + 0.25, y: y + 0.7, w: 3.4, h: 0.8, fontFace: FONT, fontSize: v.approved ? 30 : 14, bold: v.approved, italic: !v.approved, color: v.approved ? COLOURS.link : COLOURS.warning,
    });
    slide.addText(v.period ?? "", { x: x + 0.25, y: y + 1.55, w: 3.4, h: 0.35, fontFace: FONT, fontSize: 10, color: COLOURS["ink-muted"] });
  });
}

const slideNotes = (content: SlideContent) => (content.notes ? content.notes.join("\n") : notes(content.values));

/** `forCanva` makes the version Canva can import: the chart as shapes, and the sources on visible slides at the end. */
export async function buildPptx(slides: SlideContent[], info: DeckInfo, { forCanva = false } = {}): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 inches (16:9)
  pptx.title = `${info.codeName}: executive deck (synthetic)`;
  pptx.company = "A2IK proof of concept";
  if (info.ref) pptx.subject = info.ref;

  const sources = forCanva ? sourcesSlides(slides.map((s) => ({ number: s.number, text: slideNotes(s) }))) : [];
  for (const content of [...slides, ...sources]) {
    const slide = pptx.addSlide();
    header(slide, content, info);
    if (content.layout === "facts") factsSlide(slide, content);
    if (content.layout === "periods") periodsSlide(slide, content, forCanva);
    if (content.layout === "tiles") tilesSlide(slide, content);
    if (content.layout === "table") tableSlide(slide, content);
    if (content.layout === "gantt") ganttSlide(slide, content);
    slide.addNotes(slideNotes(content));
  }
  return (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
}
