/**
 * The results scorecard (milestone 8, decision D-25): pure functions that compare what A2IK produced with the
 * hand-written answer keys of the synthetic cases, and write the results report. The runner that loads the
 * documents lives in tests/scorecard; nothing here touches the database or an AI model.
 *
 * Every number is counted, never estimated. AI answers are the recorded ones (D-11), so extraction scores measure
 * the pipeline and the recorded answers, not a live model.
 */

export type ExpectedFact = { field: string; value: string | number; period?: string | null };
export type ActualFact = { fieldKey: string; valueText: string; valueNumber: number | null; period: string | null };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%.]+/g, " ").trim();
const STOP = new Set(["and", "the", "for", "with", "its", "of", "a", "an", "to", "in", "on"]);
const words = (s: string) => norm(s).split(" ").filter((w) => w.length > 1 && !STOP.has(w));

/**
 * Free text matches when at least 80% of the answer key's words appear in the extracted value, so a different
 * but faithful wording ("AtlasPay, AtlasHR and Atlas Managed Payroll") counts and a different fact doesn't.
 */
export function textMatches(expected: string, actual: string): boolean {
  const want = words(expected);
  const got = new Set(words(actual));
  if (want.length === 0) return norm(expected) === norm(actual);
  return want.filter((w) => got.has(w)).length / want.length >= 0.8;
}

/** Does an extracted fact match an answer-key entry? Same field, same period when the key gives one, same value. */
export function factMatches(e: ExpectedFact, a: ActualFact): boolean {
  if (a.fieldKey !== e.field) return false;
  if (e.period && (a.period ?? "").toLowerCase() !== e.period.toLowerCase()) return false;
  if (typeof e.value === "number") return a.valueNumber !== null && Math.abs(a.valueNumber - e.value) <= 0.05;
  return textMatches(e.value, a.valueText);
}

/** Match each answer-key entry to at most one extracted fact. */
export function matchFacts(expected: ExpectedFact[], actual: ActualFact[]) {
  const used = new Set<number>();
  const missed: ExpectedFact[] = [];
  for (const e of expected) {
    const i = actual.findIndex((a, k) => !used.has(k) && factMatches(e, a));
    if (i >= 0) used.add(i);
    else missed.push(e);
  }
  return { expected: expected.length, found: expected.length - missed.length, missed, extra: actual.filter((_, k) => !used.has(k)) };
}

/** Planted items (gaps, conflicts) that A2IK flagged. */
export function matchSet(expected: string[], flagged: string[]) {
  const got = new Set(flagged);
  const missed = expected.filter((x) => !got.has(x));
  return { expected: expected.length, found: expected.length - missed.length, missed };
}

export type Measure = {
  name: string;
  target: string;
  found: number;
  of: number;
  /** "at least" a share (0 to 1), or "exactly" all of them / none of them. */
  rule: { atLeast: number } | { none: true };
  detail?: string;
};

export const pct = (found: number, of: number) => (of === 0 ? 100 : Math.round((found / of) * 1000) / 10);

export function passes(m: Measure): boolean {
  if ("none" in m.rule) return m.found === 0;
  return m.of === 0 ? true : m.found / m.of >= m.rule.atLeast;
}

function resultCell(m: Measure): string {
  if ("none" in m.rule) return `${m.found} of ${m.of}`;
  return `${m.found} of ${m.of} (${pct(m.found, m.of)}%)`;
}

export type CaseResult = { name: string; documents: number; measures: Measure[]; notes: string[] };

/** The results report, as Markdown. */
export function renderReport(cases: CaseResult[], info: { date: string; command: string }): string {
  const lines = [
    "# A2IK measured results",
    "",
    `Generated ${info.date} by \`${info.command}\`. Synthetic data only.`,
    "",
    "**Read this first.** AI answers here are the recorded answers (decision D-11), not a live model. Extraction",
    "scores therefore measure A2IK's pipeline (parsing, quote checks, validation, conflict and gap detection) with",
    "those recorded answers. Live AI accuracy is **Not measured** (D-25). The planning time saving target is also",
    "**Not measured**: it needs people timing real work (see `docs/testing/uat.md`).",
    "",
  ];
  for (const c of cases) {
    lines.push(`## ${c.name}`, "", `${c.documents} synthetic documents.`, "", "| Measure | PRD target | Result | Status |", "| --- | --- | --- | --- |");
    for (const m of c.measures) lines.push(`| ${m.name} | ${m.target} | ${resultCell(m)} | ${passes(m) ? "Verified: meets target" : "Verified: below target"} |`);
    lines.push("");
    for (const m of c.measures.filter((x) => x.detail)) lines.push(`- ${m.name}: ${m.detail}`);
    for (const n of c.notes) lines.push(`- ${n}`);
    lines.push("");
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}
