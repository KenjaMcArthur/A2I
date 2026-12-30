import type PptxGenJS from "pptxgenjs";
import type { SlideContent } from "./deck-data";

/**
 * The parts of the deck that differ in the version made for Canva (decision D-32 part 2). Canva's PowerPoint
 * import doesn't support charts, and speaker notes may be lost, so the chart is drawn with plain shapes and
 * the sources get their own visible slides.
 */
export type ChartSeries = { name: string; color: string; bars: { value: number; display: string }[] };
type Box = { x: number; y: number; w: number; h: number };

/** Pure: where each bar goes. Heights share one scale that always includes zero, so negative figures hang below the line. */
export function barLayout(series: ChartSeries[], groups: number, area: Box) {
  const values = series.flatMap((s) => s.bars.map((b) => b.value));
  const top = Math.max(0, ...values);
  const bottom = Math.min(0, ...values);
  const scale = area.h / (top - bottom || 1);
  const zeroY = area.y + top * scale;
  const groupW = area.w / groups;
  const barW = (groupW * 0.7) / series.length;
  const bars = series.flatMap((s, i) =>
    s.bars.map((b, g) => {
      const h = Math.abs(b.value) * scale;
      return { x: area.x + g * groupW + groupW * 0.15 + i * barW, y: b.value >= 0 ? zeroY - h : zeroY, w: barW * 0.92, h, color: s.color, display: b.display, negative: b.value < 0 };
    }),
  );
  return { zeroY, groupW, bars };
}

/** The bar chart as rectangles, lines and text, inside the box where the PowerPoint version has its chart. */
export function drawShapeChart(slide: PptxGenJS.Slide, series: ChartSeries[], periods: string[], box: Box, style: { font: string; ink: string; muted: string }) {
  const text = { fontFace: style.font, fontSize: 10, color: style.muted, align: "center" as const, valign: "middle" as const, margin: 0 };
  slide.addText("GBP, approved figures only", { ...text, fontSize: 11, x: box.x, y: box.y, w: box.w, h: 0.3 });
  const area = { x: box.x, y: box.y + 0.7, w: box.w, h: box.h - 1.75 }; // room for labels above, periods and legend below
  const { zeroY, groupW, bars } = barLayout(series, periods.length, area);
  for (const b of bars) {
    if (b.h > 0) slide.addShape("rect", { x: b.x, y: b.y, w: b.w, h: Math.max(0.02, b.h), fill: { color: b.color }, line: { color: b.color, width: 0 } });
    slide.addText(b.display, { ...text, fontSize: 9, color: style.ink, x: b.x - 0.15, y: b.negative ? b.y + b.h : b.y - 0.27, w: b.w + 0.3, h: 0.25, fit: "shrink" });
  }
  slide.addShape("line", { x: area.x, y: zeroY, w: area.w, h: 0, line: { color: style.muted, width: 1 } });
  const below = area.y + area.h + 0.3;
  periods.forEach((p, g) => slide.addText(p, { ...text, x: area.x + g * groupW, y: below, w: groupW, h: 0.3 }));
  series.forEach((s, i) => {
    const w = box.w / series.length;
    slide.addShape("rect", { x: box.x + i * w + 0.3, y: below + 0.48, w: 0.15, h: 0.15, fill: { color: s.color }, line: { color: s.color, width: 0 } });
    slide.addText(s.name, { ...text, align: "left", x: box.x + i * w + 0.55, y: below + 0.4, w: w - 0.6, h: 0.3, fit: "shrink" });
  });
}

const LINE_CHARS = 150; // characters that fit on one line of the sources table at 10 points
const PAGE_LINES = 24; // lines that fit on one slide
const CELL_CHARS = 1500; // a longer note is continued in the next row

/** Pure: the speaker notes of every slide as visible "Sources and notes" slides, numbered on from slide 27. */
export function sourcesSlides(notes: { number: number; text: string }[]): SlideContent[] {
  const rows = notes.flatMap(({ number, text }) =>
    text
      .split("\n")
      .filter((line) => line.trim())
      .flatMap((line) => line.replace(/^- /, "").match(new RegExp(`.{1,${CELL_CHARS}}`, "gu")) ?? [])
      .map((line) => ({ cells: [String(number), line], approved: true })),
  );
  const pages: (typeof rows)[] = [];
  let used = PAGE_LINES;
  for (const row of rows) {
    const lines = Math.ceil(row.cells[1].length / LINE_CHARS) + 0.4; // 0.4 for the space around each row
    if (used + lines > PAGE_LINES) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1)!.push(row);
    used += lines;
  }
  return pages.map((page, i) => ({
    number: 28 + i,
    key: `sources-${i + 1}`,
    layout: "table",
    title: `Sources and notes${pages.length > 1 ? ` (${i + 1} of ${pages.length})` : ""}`,
    isDraft: false,
    values: [],
    periods: [],
    table: { columns: ["Slide", "Source or note"], widths: [0.8, 11.5], rows: page, compact: true },
    notes: ["The same text as the speaker notes of the slides before."],
  }));
}
