import { describe, expect, it } from "vitest";
import type { SlideContent } from "@/modules/presentation/deck-data";
import { amountsIn, fillFigures, slideFigures, unmatchedAmounts } from "@/modules/presentation/typed-figures";
import { SAMPLE_SLIDES } from "../support/sample-slides";

/** The number check: typed money and percentages against the approved figures on the slide (decision D-37 part 2). */
const financial = SAMPLE_SLIDES.find((s) => s.number === 5)!;
const check = (text: string, slide: SlideContent = financial) => unmatchedAmounts(text, slide, slide.title);

describe("finding amounts in words", () => {
  it.each([
    ["Revenue should reach £6m", ["£6m"]],
    ["up 11.1% to £5,200,000.", ["11.1%", "£5,200,000"]],
    ["about 5.2 million pounds, or GBP 5.2m", ["5.2 million pounds", "GBP 5.2m"]],
    ["a margin of 18 per cent, 2 percentage points up", ["18 per cent", "2 percentage points"]],
    ["£1.5bn, $3k and 200k", ["£1.5bn", "$3k", "200k"]],
    ["In FY2025 we ran 12 projects over 100 days for 3 M&A teams by 31 March 2027", []],
    ["Growth is strong", []],
  ])("%s", (text, found) => expect(amountsIn(text).map((a) => a.text)).toEqual(found));
});

describe("the number check", () => {
  it("accepts an approved figure, also rounded or written another way", () => {
    for (const text of ["£5,200,000", "£5.2m", "5.2 million", "£4.7m", "£749k", "£936k of EBITDA", "18% margin", "a fall of 11.1%", "GBP 5.2m"]) expect(check(text), text).toEqual([]);
  });

  it("refuses everything else, such as a wrong, over-rounded or foreign figure", () => {
    expect(check("Revenue should reach £6m, up 25%")).toEqual(["£6m", "25%"]);
    expect(check("£5.3m")).toEqual(["£5.3m"]);
    expect(check("£1m of EBITDA")).toEqual(["£1m"]); // £936k rounds to £1m, but that is too far off
    expect(check("$5.2m")).toEqual(["$5.2m"]);
    expect(check("5.2%")).toEqual(["5.2%"]); // right digits, wrong kind of figure
  });

  it("never treats a draft value or an unapproved table row as approved", () => {
    const draft: SlideContent = { ...financial, title: "Financial performance", values: financial.values.map((v) => ({ ...v, approved: false })) };
    expect(check("£5.2m", draft)).toEqual(["£5.2m"]);
    const table: SlideContent = { ...financial, title: "Costs", values: [], table: { columns: ["Item", "Cost"], widths: [1, 1], rows: [{ cells: ["Systems", "£60,000"], approved: true }, { cells: ["Travel", "£15,000"], approved: false }] } };
    expect(check("£60k and £15k", table)).toEqual(["£15k"]);
    expect(slideFigures(table)).toEqual([{ name: "Systems, Cost", display: "£60,000", source: "An approved record; see the sources below" }]);
  });
});

describe("inserted figures", () => {
  it("are filled in from the slide, so they follow the record", () => {
    const figures = slideFigures(financial);
    expect(figures.map((f) => f.name)).toContain("Revenue, FY2025");
    expect(fillFigures("Revenue was {Revenue, FY2025}.", figures)).toEqual({ text: "Revenue was £5,200,000.", missing: [] });
    const later = figures.map((f) => (f.name === "Revenue, FY2025" ? { ...f, display: "£5,400,000" } : f));
    expect(fillFigures("Revenue was {Revenue, FY2025}.", later).text).toBe("Revenue was £5,400,000.");
  });

  it("say so when the figure is gone, and never keep an old number", () => {
    expect(fillFigures("Was {Revenue, FY2019}", slideFigures(financial))).toEqual({ text: "Was Draft: data pending", missing: ["Revenue, FY2019"] });
  });

  it("leave out two figures that share a name, because they can't be told apart", () => {
    const twice: SlideContent = { ...financial, values: [financial.values[0], financial.values[0], financial.values[1]] };
    expect(slideFigures(twice).map((f) => f.name)).toEqual(["Revenue, FY2025"]);
  });
});
