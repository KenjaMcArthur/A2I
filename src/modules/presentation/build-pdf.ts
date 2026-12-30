import { COLOURS } from "./colours";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { slideTable } from "./slide-tables";
import type { StudioSlide } from "./studio";

/**
 * The tables-only PDF export (decision D-27): a cover with the contents, then each exported slide's title and its
 * table, from the same content as the PowerPoint and Excel files. Built with pdf-lib (free, already a dependency);
 * it draws text and lines only, no slide pictures. Rows that aren't approved are printed in amber italics as draft.
 */
type Info = { codeName: string; generatedAt: Date; generatedBy: string; versionLabel: string };

const [W, H, M] = [842, 595, 40]; // A4 landscape, in points
const colour = (hex: string) => rgb(...([0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));
const BRAND = colour(COLOURS.primary);
const INK = colour(COLOURS.ink);
const MUTED = colour(COLOURS["ink-muted"]);
const AMBER = colour(COLOURS.warning);
const LINE = colour(COLOURS.line);
const SIZE = 8.5;
const LEADING = 11;

/** The built-in PDF fonts cover Western European characters only; anything else is replaced so export never fails. */
function printable(text: string, font: PDFFont): string {
  const swaps: Record<string, string> = { "→": "->", "≥": ">=", "≤": "<=", "✓": "Yes", "−": "-" };
  return [...text]
    .map((ch) => {
      try {
        font.encodeText(ch);
        return ch;
      } catch {
        return swaps[ch] ?? "?";
      }
    })
    .join("");
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of printable(text, font).split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
        lines.push(line);
        line = word;
      } else line = candidate;
    }
    lines.push(line);
  }
  return lines;
}

export async function buildPdf(slides: StudioSlide[], info: Info): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${info.codeName}: executive deck tables`);
  pdf.setCreator("A2IK proof of concept");
  pdf.setCreationDate(info.generatedAt);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);

  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = H - M;
  };
  const room = (needed: number) => {
    if (y - needed < M + 20) newPage();
  };
  const write = (text: string, font: PDFFont, size: number, color: ReturnType<typeof rgb>, after = 4) => {
    const lines = wrap(text, font, size, W - 2 * M);
    room(lines.length * size * 1.35);
    for (const l of lines) {
      page.drawText(l, { x: M, y: y - size, size, font, color });
      y -= size * 1.35;
    }
    y -= after;
  };
  const table = (columns: string[], widths: number[], rows: { cells: string[]; approved: boolean }[]) => {
    const unit = (W - 2 * M) / widths.reduce((a, b) => a + b, 0);
    const draw = (cells: string[], font: PDFFont, color: ReturnType<typeof rgb>, header: boolean) => {
      const wrapped = cells.map((t, c) => wrap(t, font, SIZE, widths[c] * unit - 8));
      const height = Math.max(...wrapped.map((l) => l.length)) * LEADING + 6;
      if (y - height < M + 20) {
        newPage();
        if (!header) draw(columns, bold, rgb(1, 1, 1), true); // repeat the header on a new page
      }
      if (header) page.drawRectangle({ x: M, y: y - height, width: W - 2 * M, height, color: BRAND });
      let x = M;
      wrapped.forEach((lines, c) => {
        lines.forEach((l, i) => page.drawText(l, { x: x + 4, y: y - 10 - i * LEADING, size: SIZE, font, color }));
        x += widths[c] * unit;
      });
      y -= height;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
    };
    room(60);
    draw(columns, bold, rgb(1, 1, 1), true);
    for (const r of rows) draw(r.cells, r.approved ? regular : italic, r.approved ? INK : AMBER, false);
    y -= 8;
  };

  // Cover and contents.
  write(`${info.codeName}: executive deck tables`, bold, 20, BRAND, 2);
  write("Synthetic data. Built from approved records only; anything not approved is marked as draft.", regular, 10, MUTED, 2);
  write(`${info.versionLabel} · Generated ${info.generatedAt.toISOString().slice(0, 10)} by ${info.generatedBy}`, regular, 10, MUTED, 14);
  table(["Slide", "Title", "Status"], [1, 10, 2.5], slides.map((s) => ({ cells: [String(s.number), s.title, s.isDraft ? "Draft: data pending" : "All approved"], approved: !s.isDraft })));

  for (const s of slides) {
    newPage();
    write(`Slide ${s.number}`, bold, 9, MUTED, 0);
    write(s.title, bold, 15, BRAND, 2);
    if (s.isDraft) write("Draft: data pending", italic, 9, AMBER, 2);
    y -= 6;
    const t = slideTable(s);
    if (t.rows.length) table(t.columns, t.widths, t.rows);
    else write("Nothing to show yet.", italic, 9, MUTED);
    for (const n of t.notes) write(n, italic, 8, MUTED, 2);
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) =>
    p.drawText(printable(`${info.codeName} · ${info.versionLabel} · page ${i + 1} of ${pages.length}`, regular), { x: M, y: 20, size: 7.5, font: regular, color: MUTED }),
  );
  return pdf.save();
}
