/**
 * Turns the plain document content in documents.ts into Word and PDF files.
 * A document is a list of sections; a section is a heading and a list of blocks (paragraph, bullets or table).
 */
import { AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, Packer, PageNumber, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export type Block = string | { bullets: string[] } | { table: string[][]; widths?: number[] };
export type Section = { heading: string; blocks: Block[] };
/** `project` is the code name in the page header and footer (default "Project Brij"). */
export type Doc = { file: string; title: string; subtitle: string; sections: Section[]; newPagePerSection?: boolean; project?: string };

const NOTICE = "Entirely fictional. Synthetic test material for the A2IK proof of concept; it describes no real company or person.";
const NAVY = "14304F";
const LINE = { style: BorderStyle.SINGLE, size: 4, color: "C9D3DE" };
const BORDERS = { top: LINE, bottom: LINE, left: LINE, right: LINE };
const PAGE_WIDTH = 9026; // usable width of A4 with 2.54 cm margins, in twentieths of a point

function wordTable(rows: string[][], widths?: number[]) {
  const shares = widths ?? rows[0].map(() => 1);
  const totalShare = shares.reduce((a, b) => a + b, 0);
  const columns = shares.map((s) => Math.floor((PAGE_WIDTH * s) / totalShare));
  return new Table({
    width: { size: columns.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: columns,
    rows: rows.map(
      (row, r) =>
        new TableRow({
          tableHeader: r === 0,
          cantSplit: true,
          children: row.map(
            (text, c) =>
              new TableCell({
                width: { size: columns[c], type: WidthType.DXA },
                borders: BORDERS,
                margins: { top: 60, bottom: 60, left: 100, right: 100 },
                shading: r === 0 ? { type: ShadingType.CLEAR, fill: NAVY, color: "auto" } : undefined,
                children: [new Paragraph({ children: [new TextRun({ text, size: 18, bold: r === 0, color: r === 0 ? "FFFFFF" : undefined })] })],
              }),
          ),
        }),
    ),
  });
}

export async function toWord(doc: Doc): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [
    new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: doc.title, bold: true, size: 36, color: NAVY })] }),
    new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: doc.subtitle, size: 22, color: "51647A" })] }),
    new Paragraph({ spacing: { after: 240 }, children: [new TextRun({ text: NOTICE, italics: true, size: 18, color: "51647A" })] }),
  ];
  for (const s of doc.sections) {
    children.push(new Paragraph({ text: s.heading, heading: HeadingLevel.HEADING_1, keepNext: true }));
    for (const b of s.blocks) {
      if (typeof b === "string") children.push(new Paragraph({ text: b, spacing: { after: 140 } }));
      else if ("bullets" in b) b.bullets.forEach((t) => children.push(new Paragraph({ text: t, bullet: { level: 0 }, spacing: { after: 80 } })));
      else children.push(wordTable(b.table, b.widths), new Paragraph({ text: "", spacing: { after: 100 } }));
    }
  }
  const small = (text: string) => new TextRun({ text, size: 16, color: "7A8898" });
  return Packer.toBuffer(
    new Document({
      creator: "A2IK synthetic test data generator",
      title: `${doc.title} (synthetic)`,
      styles: {
        default: {
          document: { run: { font: "Calibri", size: 21 } },
          heading1: { run: { font: "Calibri", size: 27, bold: true, color: NAVY }, paragraph: { spacing: { before: 300, after: 120 } } },
        },
      },
      sections: [
        {
          properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1300, left: 1440, right: 1440 } } },
          headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [small(`${doc.project ?? "Project Brij"} | synthetic test document`)] })] }) },
          footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [small("Page "), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "7A8898" })] })] }) },
          children,
        },
      ],
    }),
  );
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  return line ? [...lines, line] : lines;
}

/** Paragraphs are never split across pages, so every quote sits on one page. */
export async function toPdf(doc: Doc): Promise<Uint8Array> {
  const fixedDate = new Date("2026-12-01T00:00:00Z");
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle(`${doc.title} (synthetic)`);
  pdf.setAuthor("A2IK synthetic test data");
  pdf.setCreationDate(fixedDate);
  pdf.setModificationDate(fixedDate);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [W, H, M] = [595, 842, 62];
  const navy = rgb(0.08, 0.19, 0.31);
  const ink = rgb(0.1, 0.13, 0.18);
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = H - M;
  };
  const room = (needed: number) => {
    if (y - needed < 60) newPage();
  };
  const write = (text: string, font: PDFFont, size: number, color: ReturnType<typeof rgb>, after: number, indent = 0, keepWith = 0) => {
    const lines = wrap(text, font, size, W - 2 * M - indent);
    room(lines.length * size * 1.42 + keepWith);
    if (indent) page.drawText("•", { x: M + 2, y: y - size, size, font, color });
    for (const l of lines) {
      page.drawText(l, { x: M + indent, y: y - size, size, font, color });
      y -= size * 1.42;
    }
    y -= after;
  };
  const table = (rows: string[][], widths?: number[]) => {
    const shares = widths ?? rows[0].map(() => 1);
    const unit = (W - 2 * M) / shares.reduce((a, b) => a + b, 0);
    rows.forEach((row, r) => {
      const font = r === 0 ? bold : regular;
      const cells = row.map((t, c) => wrap(t, font, 9, shares[c] * unit - 10));
      const height = Math.max(...cells.map((c) => c.length)) * 12.5 + 8;
      room(r === 0 ? height + 30 : height);
      if (r === 0) page.drawRectangle({ x: M, y: y - height, width: W - 2 * M, height, color: navy });
      let x = M;
      cells.forEach((lines, c) => {
        lines.forEach((l, i) => page.drawText(l, { x: x + 5, y: y - 13 - i * 12.5, size: 9, font, color: r === 0 ? rgb(1, 1, 1) : ink }));
        x += shares[c] * unit;
      });
      y -= height;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rgb(0.79, 0.83, 0.87) });
    });
    y -= 12;
  };

  write(doc.title, bold, 22, navy, 4);
  write(doc.subtitle, regular, 12, rgb(0.32, 0.39, 0.48), 6);
  write(NOTICE, regular, 9, rgb(0.32, 0.39, 0.48), 16);
  for (const s of doc.sections) {
    if (doc.newPagePerSection) newPage();
    write(s.heading, bold, 15, navy, 6, 0, 50);
    for (const b of s.blocks) {
      if (typeof b === "string") write(b, regular, 10.5, ink, 8);
      else if ("bullets" in b) b.bullets.forEach((t) => write(t, regular, 10.5, ink, 4, 14));
      else table(b.table, b.widths);
    }
    y -= 10;
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(`${doc.project ?? "Project Brij"} | synthetic test document | page ${i + 1} of ${pages.length}`, { x: M, y: 32, size: 8, font: regular, color: rgb(0.45, 0.5, 0.58) }));
  return pdf.save({ useObjectStreams: false });
}
