import { describe, expect, it } from "vitest";
import { buildPptx } from "@/modules/presentation/build-pptx";
import { compareDecks } from "@/modules/presentation/compare-decks";
import { commentBox, commentsOverFigures, drawSlide, tableTooLong, wordsArea, type Shape } from "@/modules/presentation/draw-slide";
import { readPptx } from "@/modules/presentation/read-pptx";
import { applySettings, deckHash, reviewWarnings, type Comment, type Setting } from "@/modules/presentation/studio";
import { STANDARD_LOOKS } from "@/modules/presentation/themes";
import { SAMPLE_INFO, SAMPLE_SLIDES } from "../support/sample-slides";

/** Words, boxes, layouts and order that people add to the code-built slides (decision D-37 part 2). */
const none = { customTitle: null, included: true, editorName: "Alex Morgan" };
const on5 = (over: Partial<Setting>): Setting => ({ slideNumber: 5, ...none, ...over });
const box: Comment = { id: "c1", slideNumber: 5, text: "Recurring revenue is the base.", x: 0, y: 0.77, w: 0.5, h: 0.23 };
const five = (settings: Setting[], comments: Comment[] = []) => applySettings(SAMPLE_SLIDES, settings, comments).find((s) => s.number === 5)!;
const labels = { codeName: "Project Atlas", footer: "Synthetic data" };
const look = STANDARD_LOOKS[0];
const texts = (shapes: Shape[]) => shapes.flatMap((s) => (s.kind === "text" ? [s.text] : []));

describe("the deck's fingerprint", () => {
  const before = deckHash(applySettings(SAMPLE_SLIDES, []));
  it("is the one older approvals were given when nothing new is used", () => {
    // Worked out with the code before part 2, so approvals made then still count.
    expect(before).toBe("fe7b6f8f6ef111cfb2f5540c9c78bd4ee558470b8e971d79e0a88af3a9ba6851");
    expect(deckHash(applySettings(SAMPLE_SLIDES, [on5({ takeaway: " ", notes: "", figuresSeen: {} })], [{ ...box, text: " " }]))).toBe(before);
  });
  it.each<[string, Setting[], Comment[]]>([
    ["a takeaway", [on5({ takeaway: "Growth and margin improved." })], []],
    ["speaker notes", [on5({ notes: "Open with revenue." })], []],
    ["a commentary box", [], [box]],
    ["a layout", [on5({ arrangement: "side" })], []],
    ["the order", [on5({ position: 27 })], []],
  ])("changes with %s, so the deck needs approving again", (_, settings, comments) => {
    expect(deckHash(applySettings(SAMPLE_SLIDES, settings, comments))).not.toBe(before);
  });
  it("changes when a commentary box moves", () => {
    const hash = (c: Comment) => deckHash(applySettings(SAMPLE_SLIDES, [], [c]));
    expect(hash({ ...box, x: 0.3 })).not.toBe(hash(box));
  });
});

describe("words on a slide", () => {
  it("block approval while a typed figure isn't approved, in every kind of text", () => {
    const wrong = "It should reach £6m";
    for (const s of [five([on5({ customTitle: wrong })]), five([on5({ takeaway: wrong })]), five([on5({ notes: wrong })]), five([], [{ ...box, text: wrong }])]) {
      expect(s.problems).toEqual(["£6m isn't an approved figure on this slide. Change it, or insert an approved figure."]);
    }
    expect(reviewWarnings([five([on5({ takeaway: wrong })])]).filter((w) => w.blocks)).toHaveLength(1);
    expect(five([on5({ takeaway: "It reached £5.2m" })]).problems).toEqual([]);
  });

  it("never change a figure, a table cell or the sources", () => {
    const plain = five([]);
    const written = five([on5({ customTitle: "Mine", takeaway: "Mine", notes: "Mine", arrangement: "side" })], [box]);
    expect(written.values).toEqual(plain.values);
    expect(written.codeTitle).toBe(plain.codeTitle);
    expect(written.isDraft).toBe(plain.isDraft);
  });

  it("ask for another look when a figure moved after they were written", () => {
    const seen = { "Revenue, FY2025": "£5,000,000", "Revenue, FY2024": "£4,680,000" };
    const s = five([on5({ takeaway: "Growth is strong", figuresSeen: seen })]);
    expect(s.changedFigures).toEqual(["Revenue, FY2025 was £5,000,000 and is now £5,200,000"]);
    expect(reviewWarnings([s]).map((w) => w.message)).toContain("Check your wording: Revenue, FY2025 was £5,000,000 and is now £5,200,000.");
    expect(five([on5({ figuresSeen: seen })]).changedFigures).toEqual([]); // no words, nothing to check
  });

  it("stay hidden from people who may not read them, including a rewritten title", () => {
    const [s] = applySettings([SAMPLE_SLIDES[1]], [on5({ customTitle: "Private", takeaway: "Private", notes: "Private", figuresSeen: { x: "secret" } })], [{ ...box, text: "Private" }], () => false);
    expect(JSON.stringify(s)).not.toMatch(/Private|secret/);
    expect(s.title).toBe(SAMPLE_SLIDES[1].title);
  });
});

describe("drawing the words", () => {
  const slide = five([on5({ takeaway: "Growth and margin improved together.", arrangement: "below" })], [box]);

  it("puts the takeaway after the title, and never moves the slide marker or title", () => {
    expect(texts(drawSlide(slide, look, labels)).slice(0, 3)).toEqual(["PROJECT ATLAS · SLIDE 5", slide.title, "Growth and margin improved together."]);
  });

  it("keeps every commentary box inside the content area, clear of title, draft marker and footer", () => {
    for (const theme of STANDARD_LOOKS) {
      const area = wordsArea(slide, theme);
      const b = commentBox(area, { x: 0, y: 0, w: 1, h: 1 });
      expect(b.y).toBeGreaterThan(theme.frame.title.y + theme.frame.title.h);
      expect(b.y + b.h).toBeLessThanOrEqual(theme.frame.footnote.y);
    }
  });

  it("makes room for commentary, and says when a box lies over the figures", () => {
    expect(commentsOverFigures(slide, look)).toEqual([]);
    expect(commentsOverFigures(five([on5({ arrangement: "side" })], [{ ...box, x: 0.71, y: 0, w: 0.29, h: 1 }]), look)).toEqual([]);
    expect(commentsOverFigures(five([], [{ ...box, y: 0 }]), look)).toEqual(["c1"]);
  });

  it("can put the chart first without losing it", () => {
    const shapes = drawSlide(five([on5({ arrangement: "chart-left" })]), look, labels);
    const at = (kind: string) => shapes.find((s) => s.kind === kind)!.box;
    expect(at("chart").x + at("chart").w).toBeLessThanOrEqual(at("table").x);
  });
});

describe("a long table with a takeaway in a low template", () => {
  const long = { ...SAMPLE_SLIDES.find((s) => s.number === 9)!, takeaway: "Two risks need attention.", arrangement: "side" as const };
  const low = (h: number) => ({ ...look, frame: { ...look.frame, content: { ...look.frame.content, h } } });

  it("gives up the spare height in its rows before its words get smaller, and ends above the footnote", () => {
    const t = drawSlide(long, low(4.2), { codeName: "Atlas", footer: "" }).find((s) => s.kind === "table")!;
    if (t.kind !== "table") throw new Error("no table");
    expect(t.size).toBe(8); // the starting size in a low template: only the spare height went
    expect(t.rowHeight * t.rows.length).toBeLessThanOrEqual(t.box.h + 0.01);
    expect(tableTooLong(long, low(4.2))).toBe(false);
    expect(tableTooLong(long, low(3.4))).toBe(false); // about what PowerPoint's Facet leaves
  });

  it("is reported when even the smallest size doesn't fit", () => {
    expect(tableTooLong(long, low(2))).toBe(true);
  });
});

describe("the PowerPoint file", () => {
  const settings = [on5({ takeaway: "Growth and margin improved together.", notes: "Open with recurring revenue.", position: 0 })];
  const build = (s = settings, c: Comment[] = [{ ...box, text: "First line\nSecond line" }]) => buildPptx(applySettings(SAMPLE_SLIDES, s, c), SAMPLE_INFO);

  it("holds every edit, in the new order", async () => {
    const { slides } = await readPptx(await build());
    expect(slides.map((s) => s.number)).toEqual([5, 2, 6, 9, 16]);
    expect(slides[0].texts[1]).toEqual({ text: SAMPLE_SLIDES[1].title, where: "Title" });
    const words = slides[0].texts.map((t) => t.text);
    expect(words).toEqual(expect.arrayContaining(["Growth and margin improved together.", "First line", "Second line"]));
  });

  it("puts the person's notes above the locked sources", async () => {
    const JSZip = (await import("jszip")).default;
    const notes = await (await JSZip.loadAsync(await build())).file("ppt/notesSlides/notesSlide1.xml")!.async("string");
    expect(notes.indexOf("Open with recurring revenue.")).toBeGreaterThan(0);
    expect(notes.indexOf("Sources (approved records only):")).toBeGreaterThan(notes.indexOf("Open with recurring revenue."));
  });

  it("can still be checked when it comes back, also in another order", async () => {
    const sent = (await readPptx(await build())).slides;
    expect(compareDecks(sent, sent)).toEqual({ changes: [], missingSlides: [], addedSlides: 0 });
    const returned = (await readPptx(await build([on5({ takeaway: "Growth and margin fell." })]))).slides; // standard order, other words
    expect(compareDecks(sent, returned)).toEqual({ changes: [{ slide: 5, kind: "changed", where: null, sent: "Growth and margin improved together.", now: "Growth and margin fell.", figure: false }], missingSlides: [], addedSlides: 0 });
  });
});
