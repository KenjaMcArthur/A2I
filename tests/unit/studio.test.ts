import { describe, expect, it } from "vitest";
import { applySettings, deckHash, reviewWarnings, sectionOf, SECTIONS } from "@/modules/presentation/studio";
import { DRAFT, type SlideContent } from "@/modules/presentation/deck-data";

const slide = (number: number, over: Partial<SlideContent> = {}): SlideContent => ({
  number,
  key: `s${number}`,
  layout: "table",
  title: `Built title ${number}`,
  isDraft: false,
  values: [],
  periods: [],
  table: { columns: ["A"], widths: [1], rows: [{ cells: ["x"], approved: true }] },
  ...over,
});

describe("Presentation Studio rules", () => {
  it("the six PRD sections cover slides 1 to 27 once each", () => {
    const covered = SECTIONS.flatMap((s) => Array.from({ length: s.to - s.from + 1 }, (_, i) => s.from + i));
    expect(covered).toEqual(Array.from({ length: 27 }, (_, i) => i + 1));
    expect(sectionOf(16).label).toBe("Operational plan");
  });

  it("applies a person's title and keeps the built one in the notes", () => {
    const [a, b] = applySettings([slide(1), slide(2)], [{ slideNumber: 2, customTitle: "Their words", included: false, editorName: "Alex Morgan" }]);
    expect(a).toMatchObject({ title: "Built title 1", titleEditedBy: null, included: true });
    expect(b).toMatchObject({ title: "Their words", codeTitle: "Built title 2", titleEditedBy: "Alex Morgan", included: false });
    expect(b.notes![0]).toBe('Title written by Alex Morgan; the title built from the records was: "Built title 2".');
  });

  it("an empty custom title falls back to the built one", () => {
    const [a] = applySettings([slide(1)], [{ slideNumber: 1, customTitle: "   ", included: true, editorName: "Alex Morgan" }]);
    expect(a.title).toBe("Built title 1");
    expect(a.titleEditedBy).toBeNull();
  });

  it("the fingerprint changes with titles, cells and choices, and ignores left-out slides' content", () => {
    const base = applySettings([slide(1), slide(2)], []);
    const h = deckHash(base);
    expect(deckHash(applySettings([slide(1), slide(2)], []))).toBe(h);
    expect(deckHash(applySettings([slide(1), slide(2)], [{ slideNumber: 1, customTitle: "New", included: true, editorName: null }]))).not.toBe(h);
    expect(deckHash(applySettings([slide(1), slide(2, { table: { columns: ["A"], widths: [1], rows: [{ cells: ["y"], approved: true }] } })], []))).not.toBe(h);
    const without2 = deckHash(applySettings([slide(1), slide(2)], [{ slideNumber: 2, customTitle: null, included: false, editorName: null }]));
    expect(without2).not.toBe(h);
    expect(deckHash(applySettings([slide(1), slide(2, { title: "Changed" })], [{ slideNumber: 2, customTitle: null, included: false, editorName: null }]))).toBe(without2);
  });

  it("warns about drafts, edited titles and left-out slides", () => {
    const slides = applySettings(
      [
        slide(1, { isDraft: true, table: { columns: ["A"], widths: [1], rows: [{ cells: [DRAFT], approved: false }, { cells: [DRAFT], approved: false }] } }),
        slide(2),
        slide(3, { isDraft: true }),
      ],
      [
        { slideNumber: 2, customTitle: "Mine", included: true, editorName: "Sam Patel" },
        { slideNumber: 3, customTitle: null, included: false, editorName: null },
      ],
    );
    expect(reviewWarnings(slides).map((w) => w.message)).toEqual([
      "Draft: 2 items are missing or waiting for review.",
      "Title written by Sam Patel, not built from the records.",
      "1 slide is left out of exports.",
    ]);
  });
});
