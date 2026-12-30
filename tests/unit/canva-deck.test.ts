import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildPptx } from "@/modules/presentation/build-pptx";
import { sourcesSlides } from "@/modules/presentation/canva-slides";
import { barLayout } from "@/modules/presentation/draw-slide";
import type { SlideContent, SlideValue } from "@/modules/presentation/deck-data";
import { readPptx } from "@/modules/presentation/read-pptx";

/** The deck version for Canva: no chart objects, and every source on a visible slide (decision D-32 part 2). */
const value = (fieldKey: string, label: string, period: string, number: number, source: string): SlideValue => ({
  fieldKey, label, period, number, display: `£${number.toLocaleString("en-GB")}`, approved: true, sources: [source],
});
const slide5: SlideContent = {
  number: 5, key: "financial", layout: "periods", title: "Revenue grew", isDraft: false, periods: ["FY2024", "FY2025"],
  values: [value("revenue", "Revenue", "FY2024", 4700000, "Financial pack, P&L!A1"), value("revenue", "Revenue", "FY2025", 5200000, "Financial pack, P&L!A2"), value("ebitda", "EBITDA", "FY2024", 800000, "Financial pack, P&L!A3"), value("ebitda", "EBITDA", "FY2025", 936000, "Financial pack, P&L!A4")],
  chart: { fields: ["revenue", "ebitda"] },
};
const info = { codeName: "Project Atlas", generatedAt: new Date("2027-01-04T10:00:00Z"), generatedBy: "Alex Morgan", versionLabel: "Approved version 1", ref: "A2IK-0123ABCD" };

describe("the deck for Canva", () => {
  it("has no chart object, but the same words and figures plus every source on a visible slide", async () => {
    const file = await buildPptx([slide5], info, { forCanva: true });
    const names = Object.keys((await JSZip.loadAsync(file)).files);
    expect(names.filter((n) => n.includes("charts/chart"))).toEqual([]);
    const { slides } = await readPptx(file);
    expect(slides.map((s) => s.number)).toEqual([5, 28]);
    const five = slides[0].texts.map((t) => t.text);
    expect(five.filter((t) => t === "£936,000")).toHaveLength(2); // once in the table, once above its bar
    const sources = slides[1].texts.map((t) => t.text).join("\n");
    for (const v of slide5.values) expect(sources).toContain(v.sources[0]);
  });

  it("the normal PowerPoint version keeps its editable chart and has no sources slide", async () => {
    const file = await buildPptx([slide5], info);
    expect(Object.keys((await JSZip.loadAsync(file)).files).some((n) => n.includes("charts/chart"))).toBe(true);
    expect((await readPptx(file)).slides).toHaveLength(1);
  });

  it("scales bars from zero, with negative figures below the line", () => {
    const { zeroY, bars } = barLayout([{ name: "EBITDA", colour: "000000", bars: [{ value: 300, display: "" }, { value: -100, display: "" }] }], 2, { x: 0, y: 1, w: 4, h: 4 });
    expect(zeroY).toBe(4);
    expect(bars.map((b) => [b.y, b.h])).toEqual([[1, 3], [4, 1]]);
  });

  it("spreads long notes over several slides without losing any", () => {
    const lines = Array.from({ length: 60 }, (_, i) => `- Item ${i + 1}: ${"detail ".repeat(30)}`);
    const pages = sourcesSlides([{ number: 9, text: lines.join("\n") }]);
    expect(pages.length).toBeGreaterThan(3);
    expect(pages.map((p) => p.number)).toEqual(pages.map((_, i) => 28 + i));
    expect(pages.flatMap((p) => p.table!.rows)).toHaveLength(60);
  });
});
