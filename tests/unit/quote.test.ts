import { describe, expect, it } from "vitest";
import { findQuoteRange, highlightSegments, normaliseForMatch, quoteAppearsIn } from "@/modules/knowledge-base/quote";

const page = `In FY2025 (year ended 31 March 2025) revenue was GBP 5.2 million, up 11% from GBP 4.68
million in FY2024.
EBITDA for FY2025 was GBP 936,000, an EBITDA margin of 18%.`;

describe("quote verification", () => {
  it("finds an exact quote", () => {
    expect(quoteAppearsIn("EBITDA for FY2025 was GBP 936,000", page)).toBe(true);
  });

  it("ignores line breaks, spacing, case and curly quotes", () => {
    expect(quoteAppearsIn("up 11% from GBP 4.68 million in FY2024", page)).toBe(true);
    expect(quoteAppearsIn("  ebitda   FOR fy2025 ", page)).toBe(true);
    expect(normaliseForMatch("“company’s” – x")).toBe(`"company's" - x`);
  });

  it("rejects a changed number or word", () => {
    expect(quoteAppearsIn("revenue was GBP 9.8 million", page)).toBe(false);
    expect(quoteAppearsIn("EBITDA for FY2025 was GBP 963,000", page)).toBe(false);
    expect(quoteAppearsIn("revenue grew to GBP 5.2 million", page)).toBe(false);
  });

  it("rejects quotes too short to mean anything", () => {
    expect(quoteAppearsIn("18", page)).toBe(false);
    expect(quoteAppearsIn("", page)).toBe(false);
  });

  it("maps a match across a line break back to the original text", () => {
    const quote = "GBP 4.68 million";
    const range = findQuoteRange(quote, page)!;
    expect(page.slice(range.start, range.end)).toBe("GBP 4.68\nmillion");
  });

  it("splits a page into highlighted and plain pieces", () => {
    const pieces = highlightSegments(page, ["GBP 936,000", "EBITDA margin of 18%", "not on page"]);
    expect(pieces.map((p) => p.text).join("")).toBe(page);
    expect(pieces.filter((p) => p.highlighted).map((p) => p.text)).toEqual(["GBP 936,000", "EBITDA margin of 18%"]);
  });

  it("merges overlapping highlights", () => {
    const pieces = highlightSegments(page, ["EBITDA for FY2025", "FY2025 was GBP 936,000"]);
    expect(pieces.filter((p) => p.highlighted).map((p) => p.text)).toEqual(["EBITDA for FY2025 was GBP 936,000"]);
  });
});
