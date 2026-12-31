import type { Arrangement, SlideComment, SlideContent, SlideValue } from "./deck-data";
import { DRAFT } from "./draft";
import { visible } from "./colour-maths";
import { lookForUse, type Box, type LayoutUse, type Look, type Slot } from "./look";

/**
 * Works out where everything goes on a slide, once (decision D-37). The result is a plain list of shapes in inches.
 * The PowerPoint file (build-pptx.ts) and the slide on screen (slide-canvas.tsx) are both painted from this list, so
 * they can't drift apart. Pure code: no database, no PowerPoint, no browser.
 */
export type Align = "left" | "center" | "right";
export type TextShape = {
  kind: "text";
  box: Box;
  text: string;
  size: number; // points
  colour: string;
  bold?: boolean;
  italic?: boolean;
  align?: Align;
  valign?: "top" | "middle" | "bottom";
  fill?: string;
  spacing?: number; // points between letters
  oneLine?: boolean; // shortened to fit rather than wrapped
  slot?: Slot; // the template's own box for these words
  title?: true; // the slide's title, which a person can edit
  words?: string; // "takeaway", or the id of a commentary box: other words a person can edit
};
export type Cell = { text: string; colour: string; bold?: boolean; italic?: boolean; fill?: string; align?: Align; size?: number };
export type TableShape = { kind: "table"; box: Box; widths: number[]; rowHeight: number; size: number; padding: { x: number; y: number }; line: string; rows: Cell[][]; heading: boolean; slot?: Slot };
export type ChartSeries = { name: string; colour: string; bars: { value: number; display: string }[] };
export type ChartShape = { kind: "chart"; box: Box; periods: string[]; series: ChartSeries[]; colours: { ink: string; muted: string }; slot?: Slot };
export type Shape =
  | TextShape
  | TableShape
  | ChartShape
  | { kind: "rect"; box: Box; fill: string; line?: string; round?: boolean }
  | { kind: "line"; box: Box; colour: string; width: number; dashed?: boolean };

/** What the footer says. Left out on screen, where there is no file yet. */
export type DeckLabels = { codeName: string; footer: string; short?: string }; // short: for a template's own footer, which is often narrow

/** The size for words in a box: smaller when they wouldn't fit. Letters are about half as wide as they are tall. */
export function fitTitle(text: string, box: Box, size: number, smallest = 12): number {
  for (let s = size; s > smallest; s--) {
    const lines = text.split("\n").reduce((sum, p) => sum + Math.max(1, Math.ceil((p.length * s * 0.56) / (box.w * 72))), 0);
    const room = box.h * 72 * (lines > 1 ? 0.9 : 1); // several lines need a little air above and below
    if (lines * s * 1.2 <= room + 1) return s;
  }
  return smallest;
}

/** The size at which one line of small print fits its box, never below 6 points. */
const fitLine = (text: string, w: number, size: number, spacing = 0) => Math.max(6, Math.min(size, ((w * 72) / Math.max(1, text.length) - spacing) / 0.5));

/** The ready-made layouts. "Chart first" is only for slides with a chart. */
export const ARRANGEMENTS: { key: Arrangement | "standard"; label: string; chartOnly?: true }[] = [
  { key: "standard", label: "Standard" },
  { key: "side", label: "Room for commentary on the right" },
  { key: "below", label: "Room for commentary below" },
  { key: "chart-left", label: "Chart first, then the table", chartOnly: true },
];

/** Which kind of layout a slide needs, by fixed rules: a table fills one box, a table with a chart fills two. */
const USES: Record<SlideContent["layout"], LayoutUse> = { facts: "content", table: "content", periods: "two", tiles: "plain", gantt: "plain" };
export const lookFor = (look: Look, slide: SlideContent): Look => lookForUse(look, USES[slide.layout]);

const TAKEAWAY_H = 0.45;
/** The slide's content area below the takeaway line. Commentary boxes are placed as a share of it. */
export function wordsArea(slide: SlideContent, look: Look): Box {
  const c = lookFor(look, slide).frame.content;
  return slide.takeaway === undefined ? c : { ...c, y: c.y + TAKEAWAY_H, h: c.h - TAKEAWAY_H };
}
export const commentBox = (area: Box, c: Omit<SlideComment, "id" | "text">): Box => ({ x: area.x + c.x * area.w, y: area.y + c.y * area.h, w: c.w * area.w, h: c.h * area.h });

/** The same look with the figures' area made smaller for the takeaway and the chosen arrangement. */
function arranged(slide: SlideContent, look: Look): Look {
  const area = wordsArea(slide, look);
  const content = slide.arrangement === "side" ? { ...area, w: area.w * 0.68 } : slide.arrangement === "below" ? { ...area, h: area.h * 0.73 } : area;
  // Two columns shrink and move together with the area they fill.
  const from = look.frame.content;
  const within = (b: Box): Box => ({ x: content.x + ((b.x - from.x) * content.w) / from.w, y: content.y + ((b.y - from.y) * content.h) / from.h, w: (b.w * content.w) / from.w, h: (b.h * content.h) / from.h });
  const columns = look.frame.columns?.map(within) as [Box, Box] | undefined;
  return { ...look, frame: { ...look.frame, content, columns } };
}

function comment(c: SlideComment, area: Box, look: Look): Shape[] {
  const box = commentBox(area, c);
  const inside = { x: box.x + 0.17, y: box.y, w: Math.max(0.3, box.w - 0.2), h: box.h };
  return [
    { kind: "rect", box: { ...box, w: 0.05 }, fill: visible(look.colours.accent2, look.colours.page, look.colours.ink) },
    { kind: "text", box: inside, text: c.text, size: fitTitle(c.text, inside, 13, 8), colour: look.colours.ink, valign: "top", words: c.id },
  ];
}

/** Pure: the commentary boxes that lie over the slide's figures, so the Studio can say so. */
export function commentsOverFigures(slide: SlideContent, deckLook: Look): string[] {
  const look = lookFor(deckLook, slide);
  const figures = body(slide, arranged(slide, look)).filter((s) => s.kind !== "line").map((s) => (s.kind === "table" ? { ...s.box, h: tableHeight(s) } : s.box));
  const area = wordsArea(slide, look);
  const slack = 0.03;
  return (slide.comments ?? []).filter((c) => {
    const b = commentBox(area, c);
    return figures.some((f) => b.x + slack < f.x + f.w && f.x + slack < b.x + b.w && b.y + slack < f.y + f.h && f.y + slack < b.y + b.h);
  }).map((c) => c.id);
}

export function drawSlide(slide: SlideContent, deckLook: Look, labels: DeckLabels): Shape[] {
  const look = lookFor(deckLook, slide);
  const { frame, colours } = look;
  const t = frame.title;
  const marker = `${labels.codeName.toUpperCase()} · SLIDE ${slide.number}`;
  const { ownFooter, ownNumber } = frame;
  const small = `${labels.short ?? labels.footer}\n${marker}`;
  return [
    ...(frame.panel ? [{ kind: "rect" as const, box: frame.panel, fill: colours.page }] : []),
    // The marker comes first and the title second: "Check a returned deck" finds the title that way.
    ...(ownNumber ? [{ kind: "text" as const, box: ownNumber, text: String(slide.number), size: ownNumber.size, colour: ownNumber.colour, bold: ownNumber.bold, align: ownNumber.align, valign: ownNumber.valign, slot: "number" as const }] : []),
    ownFooter
      ? { kind: "text", box: ownFooter, text: small, size: fitTitle(small, ownFooter, Math.min(8, ownFooter.size), 6), colour: ownFooter.colour, bold: ownFooter.bold, align: ownFooter.align, valign: ownFooter.valign, slot: "footer" }
      : { kind: "text", box: frame.marker, text: marker, size: fitLine(marker, frame.marker.w, 10, 3), colour: frame.marker.colour, bold: true, spacing: 2, valign: "middle", oneLine: true },
    { kind: "text", box: t, text: slide.title, size: fitTitle(slide.title, t, t.size), colour: t.colour, bold: t.bold, align: t.align, valign: t.valign, title: true, slot: "title" },
    ...(slide.takeaway !== undefined
      ? [{ kind: "text" as const, box: { x: frame.content.x, y: frame.content.y - 0.05, w: frame.content.w, h: 0.4 }, text: slide.takeaway, size: fitTitle(slide.takeaway, { ...frame.content, h: 0.4 }, 14, 9), colour: colours.ink, valign: "middle" as const, words: "takeaway" }]
      : []),
    ...(slide.isDraft
      ? [{ kind: "text" as const, box: frame.badge, text: DRAFT.toUpperCase(), size: 9, bold: true, colour: colours.warningInk, fill: colours.warningSolid, align: "center" as const, valign: "middle" as const }]
      : []),
    ...body(slide, arranged(slide, look)),
    ...(slide.comments ?? []).flatMap((c) => comment(c, wordsArea(slide, look), look)),
    ...(ownFooter ? [] : [{ kind: "text" as const, box: frame.footer, text: labels.footer, size: fitLine(labels.footer, frame.footer.w, 8), colour: colours.muted, valign: "middle" as const, oneLine: true as const }]),
  ];
}

/** What the cover page says. It holds no deal facts, so it isn't part of what the Portfolio Director approves. */
export type Cover = { title: string; subtitle: string };

/** The cover, on the template's own title page. Empty when the design has no title page; the deck then has no cover. */
export function drawCover(cover: Cover, deckLook: Look): Shape[] {
  const look = deckLook.uses?.cover;
  if (!look) return [];
  const { title: t, subtitle: s } = look.frame;
  return [
    { kind: "text", box: t, text: cover.title, size: fitTitle(cover.title, t, t.size), colour: t.colour, bold: t.bold, align: t.align, valign: t.valign, slot: "title", title: true },
    ...(s ? [{ kind: "text" as const, box: s, text: cover.subtitle, size: fitTitle(cover.subtitle, s, s.size, 9), colour: s.colour, bold: s.bold, align: s.align, valign: s.valign, slot: "subtitle" as const }] : []),
  ];
}

function body(slide: SlideContent, look: Look): Shape[] {
  if (slide.layout === "facts") return facts(slide, look);
  if (slide.layout === "periods") return periods(slide, look);
  if (slide.layout === "tiles") return tiles(slide, look);
  if (slide.layout === "table") return table(slide, look);
  return gantt(slide, look);
}

/** Templates can leave less height than A2IK's own arrangement; text and rows then shrink a little, never below 80%. */
const STANDARD_HEIGHT = 4.95;
const shrink = (look: Look) => Math.max(0.8, Math.min(1, look.frame.content.h / STANDARD_HEIGHT));

const PADDING = { x: 0.1, y: 0.05 };

/** About how tall a table will be, counting words that wrap onto more lines. Letters are about half as wide as tall; some fonts need 1.3 times their size for a line. */
function tableHeight(t: TableShape): number {
  return t.rows.reduce((sum, row) => {
    const cells = row.map((c, i) => {
      const size = c.size ?? t.size;
      const lines = Math.max(1, Math.ceil((c.text.length * size * 0.5) / ((t.widths[i] - 2 * t.padding.x) * 72)));
      return (lines * size * 1.3) / 72 + 2 * t.padding.y;
    });
    return sum + Math.max(t.rowHeight, ...cells);
  }, 0);
}

const tooTall = (t: TableShape) => tableHeight(t) > t.box.h + 0.01;

/** Makes a table fit above the small print: first the spare height in its rows goes, then the words get smaller (never below 7 points), then the cell margins. */
function fitTable(t: TableShape): TableShape {
  let fitted = t;
  while (tooTall(fitted) && fitted.rowHeight > 0.05) fitted = { ...fitted, rowHeight: fitted.rowHeight * 0.98 };
  while (tooTall(fitted) && fitted.size * 0.96 >= 7) {
    const { size, padding, rows } = fitted;
    fitted = {
      ...fitted,
      size: size * 0.96,
      padding: { ...padding, y: padding.y * 0.96 },
      rows: rows.map((row) => row.map((c) => (c.size ? { ...c, size: c.size * 0.96 } : c))),
    };
  }
  while (tooTall(fitted) && fitted.padding.y > 0.005) fitted = { ...fitted, padding: { ...fitted.padding, y: fitted.padding.y * 0.9 } };
  return fitted;
}

/** Pure: whether the slide's table is still too tall for its space, so the Studio can say so. */
export const tableTooLong = (slide: SlideContent, look: Look) => body(slide, arranged(slide, lookFor(look, slide))).some((s) => s.kind === "table" && tooTall(s));

const valueColour = (v: SlideValue, look: Look) => (v.approved ? look.table.colours.ink : look.table.colours.warning);
const heading = (text: string, look: Look, align?: Align): Cell => ({ text, bold: true, colour: look.table.heading.ink, fill: look.table.heading.fill ?? undefined, align });
/** Colours the rows below the heading as the table style does: every other row, starting with the first. */
const banded = (rows: Cell[][], look: Look) => rows.map((row, i) => {
  const fill = (i % 2 === 0 ? look.table.band : null) ?? look.table.fill;
  return fill ? row.map((c) => ({ ...c, fill })) : row;
});
const footnote = (text: string, look: Look): Shape => ({ kind: "text", box: look.frame.footnote, text, size: 9, italic: true, colour: look.colours.muted, valign: "middle" });
const missing = (text: string, box: Box, look: Look): Shape => ({ kind: "text", box, text, size: 14, italic: true, colour: look.colours.warning, align: "center", valign: "middle" });

function facts(slide: SlideContent, look: Look): Shape[] {
  const c = look.frame.content;
  const k = shrink(look);
  const rows = slide.values.map((v): Cell[] => [
    { text: v.label, colour: look.table.colours.muted, size: 12 * k },
    { text: v.display, colour: valueColour(v, look), bold: v.approved, italic: !v.approved, size: 13 * k },
  ]);
  return [fitTable({ kind: "table", box: c, widths: [c.w * 0.29, c.w * 0.71], rowHeight: 0.48 * k, size: 12 * k, padding: PADDING, line: look.table.line, rows: banded(rows, look), heading: false, slot: "content" })];
}

function periods(slide: SlideContent, look: Look): Shape[] {
  const c = look.frame.content;
  const k = shrink(look);
  const names = slide.periods.length ? slide.periods : ["Period"];
  const fields = [...new Set(slide.values.map((v) => v.fieldKey))];
  const chartFirst = slide.arrangement === "chart-left" && Boolean(slide.chart);
  // The template's own two columns, or A2IK's: a little over half for the table, the rest for the chart.
  const columns = look.frame.columns ?? (chartFirst ? [{ ...c, w: c.w * 0.455 }, { ...c, x: c.x + c.w * 0.48, w: c.w * 0.52 }] : [{ ...c, w: c.w * 0.52 }, { ...c, x: c.x + c.w * 0.545, w: c.w * 0.455 }]);
  const [tableBox, chartBox] = chartFirst ? [columns[1], columns[0]] : columns;
  const [tableSlot, chartSlot]: Slot[] = chartFirst ? ["right", "left"] : ["left", "right"];
  const rows: Cell[][] = [
    [look.table.id ? heading("", look) : { text: "", colour: look.colours.ink }, ...names.map((p) => heading(p, look, "right"))],
    ...banded(fields.map((key): Cell[] => {
      const cells = slide.values.filter((v) => v.fieldKey === key);
      return [
        { text: cells[0].label, colour: look.table.colours.muted },
        ...names.map((_, i): Cell => {
          const v = cells[i] ?? cells[0];
          return { text: v.display, colour: valueColour(v, look), italic: !v.approved, align: "right" };
        }),
      ];
    }), look),
  ];
  const label = tableBox.w / (names.length + 1);
  const shapes: Shape[] = [fitTable({ kind: "table", box: tableBox, widths: [label, ...names.map(() => label)], rowHeight: 0.45 * k, size: 12 * k, padding: PADDING, line: look.table.line, rows, heading: true, slot: tableSlot })];

  // The chart is drawn only from approved numbers.
  const chartColours = [look.colours.accent, look.colours.accent2].map((c) => visible(c, look.colours.page, look.colours.ink));
  const series = (slide.chart?.fields ?? []).flatMap((key) => {
    const cells = slide.values.filter((v) => v.fieldKey === key);
    if (cells.length === 0 || cells.some((v) => !v.approved || v.number === null)) return [];
    return [{ name: cells[0].label, bars: cells.map((v) => ({ value: v.number as number, display: v.display })) }];
  });
  const box = { ...chartBox, h: Math.min(4.8, chartBox.h) };
  if (series.length && slide.periods.length) {
    shapes.push({ kind: "chart", box, periods: slide.periods, series: series.map((s, i) => ({ ...s, colour: chartColours[i % 2] })), colours: { ink: look.colours.ink, muted: look.colours.muted }, slot: chartSlot });
  } else shapes.push(missing(`Chart: ${DRAFT}`, { ...box, y: c.y + c.h * 0.4, h: 0.5 }, look));
  return shapes;
}

function tiles(slide: SlideContent, look: Look): Shape[] {
  const c = look.frame.content;
  const gap = 0.3;
  const w = (c.w - 2 * gap) / 3;
  const h = Math.min(2.2, (c.h - gap) / 2);
  return slide.values.flatMap((v, i): Shape[] => {
    const x = c.x + (i % 3) * (w + gap);
    const y = c.y + 0.05 + Math.floor(i / 3) * (h + gap);
    const inside = { x: x + 0.3, w: w - 0.6 };
    return [
      { kind: "rect", box: { x, y, w, h }, fill: look.colours.surface, line: look.colours.line, round: true },
      { kind: "text", box: { ...inside, y: y + h * 0.1, h: 0.4 }, text: v.label, size: fitTitle(v.label, { ...inside, y, h: 0.36 }, 12, 9), colour: look.colours.muted, valign: "middle" },
      { kind: "text", box: { ...inside, y: y + h * 0.33, h: h * 0.36 }, text: v.display, size: v.approved ? 30 : 14, bold: v.approved, italic: !v.approved, colour: v.approved ? look.colours.figure : look.colours.warning, valign: "middle" },
      { kind: "text", box: { ...inside, y: y + h * 0.72, h: 0.35 }, text: v.period ?? "", size: 10, colour: look.colours.muted, valign: "middle" },
    ];
  });
}

function table(slide: SlideContent, look: Look): Shape[] {
  const c = look.frame.content;
  const k = shrink(look);
  const data = slide.table!;
  const tone = look.table.colours;
  const total = data.widths.reduce((a, b) => a + b, 0);
  const rows: Cell[][] = [
    data.columns.map((text) => heading(text, look)),
    ...banded(data.rows.map((r) =>
      r.cells.map((text, i): Cell => ({
        text,
        colour: !r.approved ? tone.warning : i === 0 && r.tone ? tone[r.tone] : tone.ink,
        bold: i === 0 && r.approved,
        italic: !r.approved,
      })),
    ), look),
  ];
  const shapes: Shape[] = [
    fitTable({
      kind: "table",
      box: c,
      widths: data.widths.map((w) => (w / total) * c.w),
      rowHeight: data.compact ? 0.29 * k : 0, // compact: a heading and 16 rows fill the content area exactly
      size: (data.compact ? 10 : 11) * k,
      padding: data.compact ? { x: 0.1, y: 0.02 } : PADDING,
      line: look.table.line,
      rows,
      heading: true,
      slot: "content",
    }),
  ];
  if (data.footnote) shapes.push(footnote(data.footnote, look));
  return shapes;
}

/** Slides 16 and 22 as a Gantt of plain shapes. Critical is red, high is amber, others purple, in every theme. */
function gantt(slide: SlideContent, look: Look): Shape[] {
  const g = slide.gantt!;
  const c = look.frame.content;
  const labelW = c.w * 0.358;
  const left = c.x + labelW;
  const width = c.w - labelW;
  const headH = 0.5;
  const rowH = Math.min(0.32, (c.h - headH) / Math.max(1, g.rows.length));
  const span = g.toDay - g.fromDay + 1;
  const x = (day: number) => left + ((Math.min(g.toDay + 1, Math.max(g.fromDay, day)) - g.fromDay) / span) * width;
  const bar: Record<string, string> = { CRITICAL: look.colours.critical, HIGH: look.colours.warningSolid };
  const bottom = rowH * g.rows.length;
  const shapes: Shape[] = [];

  g.phases.forEach((p, i) => {
    const from = x(p.from);
    const w = x(p.to + 1) - from;
    if (w < 0.05) return;
    const box = { x: from, y: c.y, w, h: headH };
    shapes.push({ kind: "rect", box, fill: i % 2 ? look.colours.surface : look.colours.tint, line: look.colours.page });
    if (w > 0.6) shapes.push({ kind: "text", box, text: p.label, size: 9, bold: true, colour: look.colours.ink, align: "center", valign: "middle" });
    shapes.push({ kind: "line", box: { x: from, y: c.y + headH, w: 0, h: bottom }, colour: look.colours.line, width: 0.75 });
  });
  g.rows.forEach((r, i) => {
    const y = c.y + headH + i * rowH;
    const from = x(r.startDay);
    shapes.push({ kind: "text", box: { x: c.x, y, w: labelW - 0.1, h: rowH }, text: `${r.ref}  ${r.title}`, size: 8.5, colour: look.colours.ink, valign: "middle", oneLine: true });
    shapes.push({ kind: "rect", box: { x: from, y: y + rowH * 0.2, w: Math.max(0.05, x(r.endDay + 1) - from), h: rowH * 0.6 }, fill: bar[r.priority] ?? look.colours.info, line: look.colours.page });
  });
  // Day 1 (completion).
  shapes.push({ kind: "line", box: { x: x(0), y: c.y, w: 0, h: headH + bottom }, colour: look.colours.ink, width: 1.5, dashed: true });
  if (g.rows.length === 0) shapes.push(missing(`${g.emptyLabel ?? "Activities"}: ${DRAFT}`, { x: left, y: c.y + c.h * 0.4, w: width, h: 0.5 }, look));
  const legend = g.legend
    ? `${g.legend}${g.hidden ? ` ${g.hidden} more not drawn.` : ""}`
    : `Red = critical, amber = high, purple = normal priority. Dashed line = Day 1 (completion).${g.hidden ? ` ${g.hidden} lower-priority activities not drawn.` : ""}`;
  shapes.push(footnote(legend, look));
  return shapes;
}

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
      return { x: area.x + g * groupW + groupW * 0.15 + i * barW, y: b.value >= 0 ? zeroY - h : zeroY, w: barW * 0.92, h, colour: s.colour, display: b.display, negative: b.value < 0 };
    }),
  );
  return { zeroY, groupW, bars };
}

/** The chart as rectangles, lines and text: used on screen, and in the Canva file, because Canva can't import charts. */
export function chartShapes({ box, periods: names, series, colours }: ChartShape): Shape[] {
  const label = { kind: "text" as const, size: 10, colour: colours.muted, align: "center" as const, valign: "middle" as const };
  const area = { x: box.x, y: box.y + 0.7, w: box.w, h: box.h - 1.75 }; // room for labels above, periods and legend below
  const { zeroY, groupW, bars } = barLayout(series, names.length, area);
  const below = area.y + area.h + 0.3;
  return [
    { ...label, size: 11, text: "GBP, approved figures only", box: { ...box, h: 0.3 } },
    ...bars.flatMap((b): Shape[] => [
      ...(b.h > 0 ? [{ kind: "rect" as const, box: { x: b.x, y: b.y, w: b.w, h: Math.max(0.02, b.h) }, fill: b.colour }] : []),
      { ...label, size: 9, colour: colours.ink, text: b.display, box: { x: b.x - 0.15, y: b.negative ? b.y + b.h : b.y - 0.27, w: b.w + 0.3, h: 0.25 }, oneLine: true },
    ]),
    { kind: "line", box: { x: area.x, y: zeroY, w: area.w, h: 0 }, colour: colours.muted, width: 1 },
    ...names.map((p, g): Shape => ({ ...label, text: p, box: { x: area.x + g * groupW, y: below, w: groupW, h: 0.3 } })),
    ...series.flatMap((s, i): Shape[] => {
      const w = box.w / series.length;
      return [
        { kind: "rect", box: { x: box.x + i * w + 0.3, y: below + 0.48, w: 0.15, h: 0.15 }, fill: s.colour },
        { ...label, align: "left", text: s.name, box: { x: box.x + i * w + 0.55, y: below + 0.4, w: w - 0.6, h: 0.3 }, oneLine: true },
      ];
    }),
  ];
}
