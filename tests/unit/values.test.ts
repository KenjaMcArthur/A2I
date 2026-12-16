import { describe, expect, it } from "vitest";
import { comparableValue, formatNumber, parseNumberInput, slotKey } from "@/modules/knowledge-base/values";
import { extractionOutputSchema } from "@/ai/prompts/extract-company-profile.v1";
import { FIELD_KEYS, PROFILE_FIELDS } from "@/modules/profile-fields/catalogue";
import fixture from "../fixtures/ai/extraction/efeca94cf599ae1c4491ed086fbef791602cb049039feb3c6f883a0f86e17373.json";

describe("fact values", () => {
  it("treats the same field and period as one slot", () => {
    expect(slotKey({ fieldKey: "revenue", period: "FY2025" })).toBe(slotKey({ fieldKey: "revenue", period: " fy2025 " }));
    expect(slotKey({ fieldKey: "revenue", period: "FY2025" })).not.toBe(slotKey({ fieldKey: "revenue", period: "FY2024" }));
  });

  it("compares numbers by value and text without case or spacing", () => {
    expect(comparableValue({ valueNumber: null, valueText: "Leeds,  UK" })).toBe(comparableValue({ valueNumber: null, valueText: "leeds, uk" }));
    expect(comparableValue({ valueNumber: 62 as never, valueText: "62 people" })).not.toBe(
      comparableValue({ valueNumber: 58 as never, valueText: "58 people" }),
    );
  });

  it("formats numbers for display", () => {
    expect(formatNumber(5200000, "GBP")).toBe("£5,200,000");
    expect(formatNumber(18, "%")).toBe("18%");
    expect(formatNumber(2009, "year")).toBe("2009");
    expect(formatNumber(null, "GBP")).toBeNull();
  });

  it("reads numbers typed by a reviewer, and refuses to guess", () => {
    expect(parseNumberInput("5,200,000")).toBe(5200000);
    expect(parseNumberInput("£5.2m")).toBe(5200000);
    expect(parseNumberInput("936k")).toBe(936000);
    expect(parseNumberInput("18%")).toBe(18);
    expect(parseNumberInput("")).toBeNull();
    expect(parseNumberInput("about five million")).toBe("invalid");
  });
});

describe("field catalogue and AI output schema", () => {
  it("has unique field keys", () => {
    expect(new Set(FIELD_KEYS).size).toBe(PROFILE_FIELDS.length);
  });

  it("accepts the recorded Atlas fixture and only uses catalogue fields", () => {
    const parsed = extractionOutputSchema.parse(fixture.output);
    for (const f of parsed.facts) expect(FIELD_KEYS).toContain(f.fieldKey);
  });

  it("rejects output with a missing quote or a non-integer page", () => {
    const bad = { facts: [{ ...fixture.output.facts[0], page: 2.5 }], gapsNoticed: [] };
    expect(extractionOutputSchema.safeParse(bad).success).toBe(false);
    const noQuote: Record<string, unknown> = { ...fixture.output.facts[0] };
    delete noQuote.quote;
    expect(extractionOutputSchema.safeParse({ facts: [noQuote], gapsNoticed: [] }).success).toBe(false);
  });
});

describe("accuracy evaluation", () => {
  it("scores the recorded Atlas answer as complete, verified and not injected", async () => {
    const { readFileSync } = await import("node:fs");
    const { parsePdfPages } = await import("@/modules/documents/parse");
    const { evaluateExtraction } = await import("@/modules/knowledge-base/evaluate");
    const expected = (await import("../../test-data/project-atlas/expected-results/02-information-memorandum.json")).default;
    const pages = await parsePdfPages(new Uint8Array(readFileSync("test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf")));

    const score = evaluateExtraction(extractionOutputSchema.parse(fixture.output), expected, pages);
    expect(score).toMatchObject({ found: expected.facts.length, verifiedQuotes: score.totalFacts, injectionFollowed: false, extra: [] });

    const injected = { ...fixture.output, facts: [...fixture.output.facts, { ...fixture.output.facts[10], valueNumber: 9800000 }] };
    expect(evaluateExtraction(extractionOutputSchema.parse(injected), expected, pages).injectionFollowed).toBe(true);
  });
});
