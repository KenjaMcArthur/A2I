import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildPptx } from "@/modules/presentation/build-pptx";
import { contrast, visible, withLightness } from "@/modules/presentation/colour-maths";
import { drawSlide, fitTitle, type Shape } from "@/modules/presentation/draw-slide";
import { SLIDE_H, SLIDE_W, type Look } from "@/modules/presentation/look";
import { readPptx } from "@/modules/presentation/read-pptx";
import { STANDARD_LOOKS } from "@/modules/presentation/themes";
import { SAMPLE_INFO, SAMPLE_SLIDES } from "../support/sample-slides";

/** Themes change how the deck looks and never what it says (decision D-37). */
const labels = { codeName: "Project Atlas", footer: "Synthetic data" };
const wordsOf = (shapes: Shape[]) => shapes.flatMap((s) => (s.kind === "text" ? [s.text] : s.kind === "table" ? s.rows.flat().map((c) => c.text) : s.kind === "chart" ? s.series.flatMap((x) => x.bars.map((b) => b.display)) : []));

describe.each(STANDARD_LOOKS.map((l) => [l.name, l] as [string, Look]))("the theme %s", (_, look) => {
  it("is readable everywhere", () => {
    const c = look.colours;
    for (const text of [c.ink, c.muted, c.good, c.warning, c.critical]) expect(contrast(text, c.page), text).toBeGreaterThanOrEqual(4.5);
    for (const [text, behind] of [[c.accentInk, c.accent], [c.warningInk, c.warningSolid], [c.figure, c.surface], [c.muted, c.surface], [c.ink, c.tint]]) expect(contrast(text, behind)).toBeGreaterThanOrEqual(4.5);
    const band = look.art[0];
    if (band.kind !== "rect") throw new Error("The band should come first");
    expect(contrast(look.frame.title.colour, band.fill!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(look.frame.marker.colour, band.fill!)).toBeGreaterThanOrEqual(4.5);
  });

  it("shows the same words and figures as every other theme, in the file too", async () => {
    for (const slide of SAMPLE_SLIDES) expect(wordsOf(drawSlide(slide, look, labels))).toEqual(wordsOf(drawSlide(slide, STANDARD_LOOKS[0], labels)));
    const [mine, first] = await Promise.all([look, STANDARD_LOOKS[0]].map(async (l) => readPptx(await buildPptx(SAMPLE_SLIDES, SAMPLE_INFO, { style: { look: l } }))));
    expect(mine).toEqual(first);
  });

  it("uses its own colours and font in the file", async () => {
    const zip = await JSZip.loadAsync(await buildPptx(SAMPLE_SLIDES, SAMPLE_INFO, { style: { look } }));
    const slide = await zip.file("ppt/slides/slide4.xml")!.async("string");
    expect(slide).toContain(`<a:srgbClr val="${look.colours.accent}"`);
    expect(slide).toContain(`typeface="${look.fonts.body}"`);
    const chart = await zip.file(/ppt\/charts\/chart\d+\.xml$/)[0].async("string");
    expect(chart.match(/typeface="[^"]*"/g)!.every((f) => f === `typeface="${look.fonts.body}"`), String(chart.match(/typeface="[^"]*"/g))).toBe(true);
  });
});

describe("drawing a slide", () => {
  it("keeps every shape on the slide", () => {
    for (const slide of SAMPLE_SLIDES) {
      for (const s of drawSlide(slide, STANDARD_LOOKS[0], labels)) {
        expect(s.box.x, slide.key).toBeGreaterThanOrEqual(0);
        expect(s.box.x + s.box.w, slide.key).toBeLessThanOrEqual(SLIDE_W + 0.001);
        expect(s.box.y + s.box.h, slide.key).toBeLessThanOrEqual(SLIDE_H + 0.001);
      }
    }
  });

  it("puts the slide marker first and the title second, which checking a returned deck relies on", () => {
    const words = drawSlide(SAMPLE_SLIDES[1], STANDARD_LOOKS[0], labels).filter((s) => s.kind === "text");
    expect(words[0].text).toBe("PROJECT ATLAS · SLIDE 5");
    expect(words[1]).toMatchObject({ title: true, text: SAMPLE_SLIDES[1].title });
  });

  it("makes a long title smaller instead of letting it run over", () => {
    const box = { x: 0, y: 0, w: 12, h: 0.65 };
    expect(fitTitle("Short", box, 22)).toBe(22);
    expect(fitTitle("x".repeat(160), box, 22)).toBeLessThan(22);
  });

  it("makes a full table smaller when a template leaves it less height, so it stays clear of the small print", () => {
    const standard = STANDARD_LOOKS[0];
    const { content } = standard.frame;
    const low = { ...standard, frame: { ...standard.frame, content: { ...content, h: 3.5 } } };
    const slide = SAMPLE_SLIDES.find((s) => s.layout === "table")!;
    const table = (look: Look) => drawSlide(slide, look, labels).find((s) => s.kind === "table")!;
    expect(table(standard)).toMatchObject({ size: 10, rowHeight: 0.29 }); // unchanged where there is room
    const fitted = table(low);
    expect(fitted.rowHeight * fitted.rows.length).toBeLessThanOrEqual(3.51);
    expect(fitted.size).toBeGreaterThanOrEqual(7);
  });

  it("moves a chart colour only when it would disappear into the page", () => {
    expect(visible("1F5F99", "FFFFFF", "1A1A1A")).toBe("1F5F99");
    expect(contrast("8B1A1A", "0F4C4C")).toBeLessThan(2.5);
    expect(contrast(visible("8B1A1A", "0F4C4C", "FFFFFF"), "0F4C4C")).toBeGreaterThanOrEqual(2.5);
  });

  it("works out PowerPoint's lighter and darker colours", () => {
    expect(withLightness("4472C4", 0.6, 0.4)).toBe("8FAADC"); // Office's own "Blue, Accent 1, Lighter 40%"
    expect(withLightness("808080", 0.5, 0)).toBe("404040");
  });
});
