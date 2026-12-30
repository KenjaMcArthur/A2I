import type { SlideContent } from "./deck-data";

/**
 * The parts of the deck that differ in the version made for Canva (decision D-32 part 2). Canva's PowerPoint
 * import doesn't support charts, and speaker notes may be lost, so the chart is drawn with plain shapes (chartShapes in
 * draw-slide.ts) and the sources get their own visible slides, made here.
 */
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
