import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPptx } from "@/modules/presentation/build-pptx";
import { compareDecks } from "@/modules/presentation/compare-decks";
import { canOpenHere, saveDeck } from "@/modules/presentation/open-deck";
import { readPptx } from "@/modules/presentation/read-pptx";
import type { SlideContent, SlideValue } from "@/modules/presentation/deck-data";

/** Reading a PowerPoint file back and comparing it with the copy that was sent (decision D-32). */
const value = (fieldKey: string, label: string, period: string, number: number): SlideValue => ({
  fieldKey, label, period, number, display: `£${number.toLocaleString("en-GB")}`, approved: true, sources: ["Financial pack, P&L!A1"],
});
const slide5: SlideContent = {
  number: 5, key: "financial", layout: "periods", title: "Revenue grew & margins held", isDraft: false, periods: ["FY2024", "FY2025"],
  values: [value("revenue", "Revenue", "FY2024", 4700000), value("revenue", "Revenue", "FY2025", 5200000), value("ebitda", "EBITDA", "FY2024", 800000), value("ebitda", "EBITDA", "FY2025", 936000)],
  chart: { fields: ["revenue", "ebitda"] },
};
const slide8: SlideContent = {
  number: 8, key: "risks", layout: "table", title: "Two risks", isDraft: false, values: [], periods: [],
  table: { columns: ["Ref", "Risk", "Score"], widths: [2, 8, 2], rows: [{ cells: ["R1", "Key person leaves", "20"], approved: true }, { cells: ["R2", "Late migration", "12"], approved: true }] },
};
const info = { codeName: "Project Atlas", generatedAt: new Date("2027-01-04T10:00:00Z"), generatedBy: "Alex Morgan", versionLabel: "Approved version 1", ref: "A2IK-0123ABCD" };
const deck = () => buildPptx([slide5, slide8], info);

/** Edit a deck the way PowerPoint would: change the XML inside the zip. */
async function edit(file: Buffer, changes: Record<string, (xml: string) => string>, remove: string[] = []) {
  const zip = await JSZip.loadAsync(file);
  for (const [key, change] of Object.entries(changes)) {
    const name = key === "chart" ? Object.keys(zip.files).find((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n))! : key;
    const before = await zip.file(name)!.async("string");
    const after = change(before);
    expect(after).not.toBe(before);
    zip.file(name, after);
  }
  remove.forEach((n) => zip.remove(n));
  return zip.generateAsync({ type: "nodebuffer" });
}
const compare = async (sent: Buffer, returned: Buffer) => compareDecks((await readPptx(sent)).slides, (await readPptx(returned)).slides);

describe("reading a PowerPoint file", () => {
  it("finds the reference, slide numbers, titles, table cells and chart figures", async () => {
    const read = await readPptx(await deck());
    expect(read.ref).toBe("A2IK-0123ABCD");
    expect(read.slides.map((s) => s.number)).toEqual([5, 8]);
    expect(read.slides[0].texts).toContainEqual({ text: "Revenue grew & margins held", where: "Title" });
    expect(read.slides[0].texts).toContainEqual({ text: "£936,000", where: "EBITDA, FY2025" });
    expect(read.slides[0].texts).toContainEqual({ text: "936000", where: "Chart: EBITDA, FY2025" });
    expect(read.slides[1].texts).toContainEqual({ text: "20", where: "R1, Score" });
  });

  it("still finds the reference in the footer when the file's properties are lost", async () => {
    const file = await edit(await deck(), { "docProps/core.xml": (x) => x.replace("A2IK-0123ABCD", "") });
    expect((await readPptx(file)).ref).toBe("A2IK-0123ABCD");
  });

  it("refuses files that aren't PowerPoint, and ones that unpack to something huge", async () => {
    await expect(readPptx(new Uint8Array([1, 2, 3]))).rejects.toThrow("isn't a PowerPoint file");
    const other = new JSZip().file("hello.txt", "hi");
    await expect(readPptx(await other.generateAsync({ type: "nodebuffer" }))).rejects.toThrow("isn't a PowerPoint file");
    const bomb = new JSZip().file("ppt/slides/slide1.xml", " ".repeat(70 * 1024 * 1024));
    await expect(readPptx(await bomb.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }))).rejects.toThrow("too large");
  });
});

describe("comparing a returned deck", () => {
  it("finds nothing in an unedited deck, even if PowerPoint splits text into pieces or rewrites a chart number", async () => {
    const sent = await deck();
    const returned = await edit(sent, {
      "ppt/slides/slide1.xml": (x) => x.replace("£936,000</a:t></a:r>", "£936,</a:t></a:r><a:r><a:t>000</a:t></a:r>"),
      chart: (x) => x.replace("<c:v>936000</c:v>", "<c:v>936000.0</c:v>"),
    });
    expect(await compare(sent, returned)).toEqual({ changes: [], missingSlides: [], addedSlides: 0 });
  });

  it("lists a changed figure, a changed title and a changed chart bar, each with its place", async () => {
    const sent = await deck();
    const returned = await edit(sent, {
      "ppt/slides/slide1.xml": (x) => x.replace("£936,000", "£1,200,000").replace("margins held", "margins soared"),
      chart: (x) => x.replace("<c:v>936000</c:v>", "<c:v>1200000</c:v>"),
    });
    expect((await compare(sent, returned)).changes).toEqual([
      { slide: 5, kind: "changed", where: "Title", sent: "Revenue grew & margins held", now: "Revenue grew & margins soared", figure: false },
      { slide: 5, kind: "changed", where: "EBITDA, FY2025", sent: "£936,000", now: "£1,200,000", figure: true },
      { slide: 5, kind: "changed", where: "Chart: EBITDA, FY2025", sent: "936000", now: "1200000", figure: true },
    ]);
  });

  it("notices two figures that swapped places", async () => {
    const sent = await deck();
    const returned = await edit(sent, { "ppt/slides/slide2.xml": (x) => x.replace("<a:t>20<", "<a:t>#<").replace("<a:t>12<", "<a:t>20<").replace("<a:t>#<", "<a:t>12<") });
    expect((await compare(sent, returned)).changes.map((c) => [c.where, c.sent, c.now])).toEqual([["R1, Score", "20", "12"], ["R2, Score", "12", "20"]]);
  });

  it("lists removed text, a missing slide and an added slide", async () => {
    const sent = await deck();
    const own = (await (await JSZip.loadAsync(sent)).file("ppt/slides/slide2.xml")!.async("string")).replace(/SLIDE 8/, "MY OWN SLIDE");
    const returned = await edit(sent, { "ppt/slides/slide1.xml": (x) => x.replace("£936,000", ""), "ppt/slides/slide2.xml": () => own });
    const result = await compare(sent, returned);
    expect(result.changes).toEqual([{ slide: 5, kind: "removed", where: "EBITDA, FY2025", sent: "£936,000", now: null, figure: true }]);
    expect(result.missingSlides).toEqual([8]);
    expect(result.addedSlides).toBe(1);
  });
});

describe("saving a deck on this PC", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is offered only when the page was opened on the PC that runs A2IK", () => {
    vi.stubEnv("A2IK_DECK_OPEN", "off");
    expect(["localhost:3000", "127.0.0.1:3000", "[::1]:3000", "localhost"].map(canOpenHere)).toEqual([true, true, true, true]);
    expect(["192.168.1.20:3000", "a2ik.example", "localhost.evil.example", null].map(canOpenHere)).toEqual([false, false, false, false]);
  });

  it("never replaces a file, and accepts only plain file names", async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), "a2ik-decks-"));
    vi.stubEnv("A2IK_DECK_FOLDER", folder);
    const saved = await saveDeck(Buffer.from("first"), "Atlas-deck.pptx");
    await expect(saveDeck(Buffer.from("second"), "Atlas-deck.pptx")).rejects.toThrow("couldn't be saved");
    expect(await readFile(saved, "utf8")).toBe("first");
    await expect(saveDeck(Buffer.from("x"), "../escape.pptx")).rejects.toThrow("Invalid deck file name");
    await expect(saveDeck(Buffer.from("x"), "a & calc.pptx")).rejects.toThrow("Invalid deck file name");
    vi.stubEnv("A2IK_DECK_FOLDER", "decks");
    await expect(saveDeck(Buffer.from("x"), "Atlas-deck.pptx")).rejects.toThrow("full path");
    await rm(folder, { recursive: true });
  });
});
