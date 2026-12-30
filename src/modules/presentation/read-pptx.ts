import JSZip from "jszip";
import { StudioError } from "./studio-error";

/**
 * Reads the words and numbers out of a PowerPoint file, slide by slide, with ordinary code (decision D-32).
 * A .pptx is a zip of XML files. The same reader is used on the deck A2IK sends and on the one that comes back,
 * so any difference is a real edit. The file is treated as untrusted: its size is limited and it is never run.
 */

/** One piece of text on a slide. `where` says which box, table cell or chart bar it is, when that is known. */
export type DeckText = { text: string; where: string | null };
/** `number` is the A2IK slide number printed on the slide ("SLIDE 5"), or null if it isn't there. */
export type DeckSlide = { number: number | null; texts: DeckText[] };
export type ReadDeck = { ref: string | null; slides: DeckSlide[] };

export const MAX_DECK_BYTES = 20 * 1024 * 1024;
const MAX_UNZIPPED = 60 * 1024 * 1024; // all the XML we read, together
const MAX_SLIDES = 200;
const MAX_TEXTS = 1500; // on one slide
const REF = /A2IK-[0-9A-F]{8}/;

const TOO_BIG = "This file is too large or complex to check. An executive deck from A2IK has at most 27 slides.";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(?:(amp|lt|gt|quot|apos)|#(\d{1,7})|#x([0-9a-fA-F]{1,6}));/g, (whole, name?: string, dec?: string, hex?: string) => {
    if (name) return ENTITIES[name];
    const code = dec ? parseInt(dec, 10) : parseInt(hex!, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
const tidy = (s: string) => decode(s).replace(/\s+/g, " ").trim();

/** Every opening and closing tag with the given names, in order, with the text that follows each. */
function* tags(xml: string, names: string): Generator<{ name: string; kind: "open" | "close" | "empty"; after: string }> {
  const pattern = new RegExp(`<(/?)(${names})(?:\\s[^<>]*|/)?>`, "g");
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(xml))) {
    const nextTag = xml.indexOf("<", pattern.lastIndex);
    yield {
      name: m[2],
      kind: m[1] ? "close" : m[0].endsWith("/>") ? "empty" : "open",
      after: xml.slice(pattern.lastIndex, nextTag === -1 ? undefined : nextTag),
    };
  }
}

/** The paragraphs and table cells of one slide's XML, in the order they appear. */
export function slideTexts(xml: string): DeckText[] {
  const out: DeckText[] = [];
  let table: string[][] | null = null; // rows of cells while inside a table
  let text = "";
  for (const t of tags(xml, "a:tbl|a:tr|a:tc|a:p|a:t|a:br")) {
    if (t.name === "a:tbl" && t.kind === "open") table = [];
    else if (t.name === "a:tbl" && table) {
      out.push(...tableTexts(table));
      table = null;
    } else if (t.name === "a:tr" && t.kind === "open") table?.push([]);
    else if (t.name === "a:tc" && t.kind === "open") text = "";
    else if (t.name === "a:tc") table?.at(-1)?.push(tidy(text));
    else if (t.name === "a:t" && t.kind === "open") text += t.after;
    else if (t.name === "a:br") text += " ";
    else if (t.name === "a:p" && t.kind === "open" && !table) text = "";
    else if (t.name === "a:p" && t.kind === "close") {
      if (table) text += " "; // several paragraphs in one cell are read as one text
      else if (tidy(text)) out.push({ text: tidy(text), where: null });
    }
  }
  // In A2IK's decks the title is the text right after "PROJECT ATLAS · SLIDE 5".
  const marker = out.findIndex((t) => slideNumber(t.text) !== null);
  if (marker >= 0 && out[marker + 1]?.where === null) out[marker + 1].where = "Title";
  return out;
}

function tableTexts(rows: string[][]): DeckText[] {
  const headings = rows[0] ?? [];
  const out: DeckText[] = [];
  rows.forEach((cells, r) =>
    cells.forEach((text, c) => {
      if (!text) return;
      const row = cells[0] || `row ${r + 1}`;
      let where = row;
      // Two-column tables are "label, value" lists; wider ones have a heading above each column.
      if (cells.length > 2) where = r === 0 ? "Table heading" : headings[c] ? `${row}, ${headings[c]}` : row;
      out.push({ text, where: c === 0 && r > 0 ? "Row label" : where });
    }),
  );
  return out;
}

/** The figures behind one chart: a text per bar, such as "5200000" at "Chart: Revenue, FY2025". */
export function chartTexts(xml: string): DeckText[] {
  const out: DeckText[] = [];
  let part: "name" | "labels" | "values" | null = null;
  let series = { name: "", labels: [] as string[], values: [] as string[] };
  for (const t of tags(xml, "c:ser|c:tx|c:cat|c:val|c:v")) {
    if (t.name === "c:ser" && t.kind === "open") series = { name: "", labels: [], values: [] };
    else if (t.name === "c:ser") series.values.forEach((v, i) => out.push({ text: v, where: `Chart: ${[series.name, series.labels[i]].filter(Boolean).join(", ")}` }));
    else if (t.name === "c:v") {
      if (t.kind !== "open") continue;
      const value = tidy(t.after);
      if (part === "name") series.name = value;
      if (part === "labels") series.labels.push(value);
      // PowerPoint may rewrite 936000 as 936000.0 when it saves; that is not a change.
      if (part === "values") series.values.push(value !== "" && Number.isFinite(Number(value)) ? String(Number(value)) : value);
    } else part = t.kind === "open" ? ({ "c:tx": "name", "c:cat": "labels", "c:val": "values" } as const)[t.name as "c:tx" | "c:cat" | "c:val"] : null;
  }
  return out;
}

function slideNumber(text: string): number | null {
  const m = text.match(/· SLIDE (\d{1,3})$/);
  return m ? Number(m[1]) : null;
}

export async function readPptx(data: Uint8Array): Promise<ReadDeck> {
  if (data.length > MAX_DECK_BYTES) throw new StudioError("The file is larger than 20 MB.");
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new StudioError("This isn't a PowerPoint file A2IK can read. Save it as .pptx, without a password, and try again.");
  }
  const budget = { left: MAX_UNZIPPED };
  const read = (name: string) => readPart(zip, name, budget);

  const names = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  if (names.length === 0) throw new StudioError("This isn't a PowerPoint file A2IK can read. Save it as .pptx, without a password, and try again.");
  if (names.length > MAX_SLIDES) throw new StudioError(TOO_BIG);

  let ref = (await read("docProps/core.xml")).match(REF)?.[0] ?? null;
  const slides: DeckSlide[] = [];
  for (const name of names) {
    const texts = slideTexts(await read(name));
    const links = await read(name.replace("slides/", "slides/_rels/") + ".rels");
    const charts = new Set([...links.matchAll(/Target="[^"<>]{0,200}\/charts\/(chart\d{1,6}\.xml)"/g)].map((m) => m[1]));
    for (const chart of charts) texts.push(...chartTexts(await read(`ppt/charts/${chart}`)));
    if (texts.length > MAX_TEXTS) throw new StudioError(TOO_BIG);
    ref ??= texts.map((t) => t.text.match(REF)?.[0]).find(Boolean) ?? null;
    slides.push({ number: texts.map((t) => slideNumber(t.text)).find((n) => n !== null) ?? null, texts });
  }
  return { ref, slides };
}

/** Unzip one file as text, stopping as soon as the shared size limit is passed (a small zip can unpack to gigabytes). */
async function readPart(zip: JSZip, name: string, budget: { left: number }): Promise<string> {
  const entry = zip.file(name);
  if (!entry) return "";
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    const stream = entry.nodeStream();
    stream.on("data", (part: Buffer) => {
      budget.left -= part.length;
      if (budget.left < 0) {
        stream.pause();
        reject(new StudioError(TOO_BIG));
      } else parts.push(part);
    });
    stream.on("error", () => reject(new StudioError("This PowerPoint file is damaged and can't be read.")));
    stream.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
  });
}
