import { describe, expect, it } from "vitest";
import { searchCorpus, stem, terms } from "@/modules/advisor/search";
import type { CorpusItem } from "@/modules/advisor/corpus";

const item = (key: string, kind: CorpusItem["kind"], title: string, text: string): CorpusItem => ({ key, kind, title, text, source: "test", href: "/" });

describe("evidence search (no AI)", () => {
  it("drops common words and trims endings so plurals and variants match", () => {
    expect(terms("What are the biggest risks?")).toEqual(["biggest", "risk"]);
    expect(stem("founders")).toBe("founder");
    expect(stem("retention")).toBe("retain");
    expect(stem("retained")).toBe("retain");
    expect(stem("liabilities")).toBe("liability");
  });

  it("ranks by matched words, title matches count double, approved records beat passages on a tie", () => {
    const corpus = [
      item("passage:1", "passage", "IM, Page 6", "No formal succession plan is in place for the founders."),
      item("risk:a", "risk", "Founder transition shorter than assumed", "The founders offer 12 months."),
      item("fact:x", "fact", "Revenue (FY2025): £5,200,000", "revenue 5200000"),
    ];
    const hits = searchCorpus("founder succession", corpus);
    // Passage: both words in its text (1 + 1). Risk: one word, in its title (2). A tie, so the approved record comes first.
    expect(hits.map((h) => h.key)).toEqual(["risk:a", "passage:1"]);
    expect(hits[0].score).toBe(2);
    expect(hits[1].score).toBe(2);
    expect(searchCorpus("succession plan", corpus).map((h) => h.key)).toEqual(["passage:1"]);
  });

  it("returns nothing for a question made only of common words", () => {
    expect(searchCorpus("what is it?", [item("fact:x", "fact", "Revenue", "revenue")])).toEqual([]);
  });

  it("limits the number of results", () => {
    const corpus = Array.from({ length: 10 }, (_, i) => item(`fact:${i}`, "fact", `Churn ${i}`, "churn"));
    expect(searchCorpus("churn", corpus, 3)).toHaveLength(3);
  });
});
