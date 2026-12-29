import { describe, expect, it } from "vitest";
import { compareRisks, InvalidRiskScoreError, scoreRisk } from "@/modules/assessment/scoring";
import { completeness, completenessByWorkstream, missingLibraryQuestions } from "@/modules/assessment/completeness";
import { LIBRARY_QUESTIONS, PRIORITY_WORKSTREAMS, WORKSTREAMS, isWorkstream, maturityLabel } from "@/modules/assessment/library";

describe("risk scoring: likelihood x highest impact (PRD section 4)", () => {
  it("uses the highest impact, not the sum or the average", () => {
    const r = scoreRisk({ likelihood: 4, urgency: 3, impacts: { financial: 2, people: 5, operational: 3 } });
    expect(r.score).toBe(20);
    expect(r.highestImpact).toBe(5);
    expect(r.highestImpactDimensions).toEqual(["people"]);
    expect(r.formula).toBe("4 (likelihood) x 5 (highest impact) = 20");
  });

  it("ignores dimensions marked not relevant (null)", () => {
    expect(scoreRisk({ likelihood: 2, urgency: 1, impacts: { financial: 3, legal: null } }).score).toBe(6);
  });

  it("puts scores in the illustrative bands: 1-6 Low, 7-14 Medium, 15-25 High", () => {
    const band = (likelihood: number, impact: number) => scoreRisk({ likelihood, urgency: 1, impacts: { financial: impact } }).band;
    expect(band(2, 3)).toBe("LOW"); // 6
    expect(band(1, 1)).toBe("LOW"); // 1
    expect(band(7 / 7, 5)).toBe("LOW"); // 5
    expect(band(2, 4)).toBe("MEDIUM"); // 8
    expect(band(3, 4)).toBe("MEDIUM"); // 12
    expect(band(3, 5)).toBe("HIGH"); // 15
    expect(band(5, 5)).toBe("HIGH"); // 25
  });

  it("flags the thresholds as illustrative", () => {
    expect(scoreRisk({ likelihood: 1, urgency: 1, impacts: { strategic: 1 } }).thresholdsIllustrative).toBe(true);
  });

  it("escalates High risks and anything with urgency 5", () => {
    expect(scoreRisk({ likelihood: 3, urgency: 2, impacts: { legal: 5 } }).escalate).toBe(true);
    expect(scoreRisk({ likelihood: 1, urgency: 5, impacts: { legal: 2 } }).escalate).toBe(true);
    expect(scoreRisk({ likelihood: 2, urgency: 4, impacts: { legal: 3 } }).escalate).toBe(false);
  });

  it("has no confidence input, so low confidence can never lower a score", () => {
    // Confidence is recorded on the risk and displayed, but scoreRisk doesn't accept it.
    const input = { likelihood: 4, urgency: 2, impacts: { technology: 4 } };
    expect(scoreRisk({ ...input, confidence: "LOW" } as typeof input).score).toBe(16);
  });

  it("rejects values outside 1 to 5, fractions, and risks with no impact rated", () => {
    expect(() => scoreRisk({ likelihood: 0, urgency: 1, impacts: { financial: 3 } })).toThrow(InvalidRiskScoreError);
    expect(() => scoreRisk({ likelihood: 6, urgency: 1, impacts: { financial: 3 } })).toThrow(InvalidRiskScoreError);
    expect(() => scoreRisk({ likelihood: 2.5, urgency: 1, impacts: { financial: 3 } })).toThrow(InvalidRiskScoreError);
    expect(() => scoreRisk({ likelihood: 2, urgency: 1, impacts: { financial: 9 } })).toThrow(InvalidRiskScoreError);
    expect(() => scoreRisk({ likelihood: 2, urgency: 1, impacts: { financial: null } })).toThrow("Rate at least one impact");
  });

  it("orders a register by score, then urgency, then title", () => {
    const rows = [
      { title: "B", score: 12, urgency: 2 },
      { title: "A", score: 12, urgency: 4 },
      { title: "C", score: 20, urgency: 1 },
      { title: "A2", score: 12, urgency: 2 },
    ];
    expect(rows.sort(compareRisks).map((r) => r.title)).toEqual(["C", "A", "A2", "B"]);
  });
});

describe("due diligence completeness", () => {
  const today = new Date("2026-12-18T12:00:00Z");
  const q = (workstream: string, status: "OPEN" | "ANSWERED" | "ACCEPTED" | "NOT_APPLICABLE", priority: "CRITICAL" | "HIGH" | "NORMAL" = "NORMAL", dueDate?: Date) => ({ workstream, status, priority, dueDate });

  it("counts only accepted and not-applicable questions as complete", () => {
    const c = completeness([q("WS02", "ACCEPTED"), q("WS02", "NOT_APPLICABLE"), q("WS02", "ANSWERED"), q("WS02", "OPEN")], today);
    expect(c).toMatchObject({ total: 4, complete: 2, answered: 1, open: 1, percent: 50 });
  });

  it("rounds down, so nearly complete never shows 100%", () => {
    const qs = Array.from({ length: 199 }, () => q("WS02", "ACCEPTED" as const)).concat([q("WS02", "OPEN")]);
    expect(completeness(qs, today).percent).toBe(99);
  });

  it("counts outstanding critical and overdue questions", () => {
    const past = new Date("2026-12-01");
    const c = completeness(
      [q("WS07", "OPEN", "CRITICAL", past), q("WS07", "ANSWERED", "CRITICAL"), q("WS07", "ACCEPTED", "CRITICAL", past), q("WS07", "OPEN", "HIGH", new Date("2027-01-10"))],
      today,
    );
    expect(c.criticalOutstanding).toBe(2);
    expect(c.overdue).toBe(1);
  });

  it("gives null, not 0%, when a workstream has no questions", () => {
    expect(completeness([], today).percent).toBeNull();
  });

  it("works per workstream in the order given", () => {
    const rows = completenessByWorkstream([q("WS02", "ACCEPTED"), q("WS05", "OPEN")], ["WS05", "WS02", "WS07"], today);
    expect(rows.map((r) => [r.workstream, r.percent])).toEqual([["WS05", 0], ["WS02", 100], ["WS07", null]]);
  });
});

describe("missing library questions", () => {
  const library = [{ key: "WS01-01", priority: "CRITICAL" as const }, { key: "WS02-01", priority: "HIGH" as const }];

  it("counts only questions the deal doesn't have, and ignores the deal's own extra questions", () => {
    expect(missingLibraryQuestions(library, [])).toEqual({ total: 2, critical: 1 });
    expect(missingLibraryQuestions(library, ["WS02-01", "WS02-99"])).toEqual({ total: 1, critical: 1 });
    expect(missingLibraryQuestions(library, ["WS01-01", "WS02-01"])).toEqual({ total: 0, critical: 0 });
  });
});

describe("assessment library", () => {
  it("has the 16 PRD workstreams and four priority ones", () => {
    expect(WORKSTREAMS).toHaveLength(16);
    expect(PRIORITY_WORKSTREAMS).toEqual(["WS02", "WS05", "WS07", "WS11"]);
  });

  it("has 88 questions covering all 16 workstreams, with unique keys and at least one critical question per priority workstream", () => {
    expect(LIBRARY_QUESTIONS).toHaveLength(88);
    expect(LIBRARY_QUESTIONS.filter((x) => x.priority === "CRITICAL")).toHaveLength(18);
    expect(new Set(LIBRARY_QUESTIONS.map((x) => x.workstream))).toEqual(new Set(WORKSTREAMS.map((w) => w.key)));
    expect(new Set(LIBRARY_QUESTIONS.map((x) => x.text)).size).toBe(88);
    const keys = LIBRARY_QUESTIONS.map((x) => x.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const question of LIBRARY_QUESTIONS) {
      expect(isWorkstream(question.workstream)).toBe(true);
      // Worded for any software company: payroll appears only as the company's own payroll (tax and HR).
      if (!["WS03", "WS04"].includes(question.workstream)) expect(`${question.text} ${question.guidance}`).not.toMatch(/payroll/i);
      expect(question.key.startsWith(question.workstream)).toBe(true);
    }
    for (const ws of PRIORITY_WORKSTREAMS) {
      expect(LIBRARY_QUESTIONS.some((x) => x.workstream === ws && x.priority === "CRITICAL")).toBe(true);
    }
  });

  it("labels maturity levels, with Unknown for no rating", () => {
    expect(maturityLabel(null)).toBe("Unknown");
    expect(maturityLabel(3)).toBe("Established");
  });
});
