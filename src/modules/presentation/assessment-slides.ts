import specsJson from "../../../library/slides/executive-deck.v6.json";
import type { Assessment } from "@/modules/assessment/queries";
import { PRIORITY_WORKSTREAMS, maturityLabel, workstreamName } from "@/modules/assessment/library";
import { DRAFT, type SlideContent, type TableRow } from "./deck-data";

/**
 * Assessment slides (milestone 3): 3 Investment thesis, 8 Operational maturity, 9 Risk assessment,
 * 10 Outstanding due diligence. Product rule 4: only APPROVED records (and ACCEPTED DD answers) are used.
 * A slide is marked draft while anything it depends on still awaits review or doesn't exist yet.
 * Scores and percentages come from the tested functions, via getAssessment. No AI.
 */
type Spec = { number: number; key: string; fallbackTitle: string };
const SPECS = new Map((specsJson.assessmentSlides as Spec[]).map((s) => [s.number, s]));
const spec = (n: number) => SPECS.get(n)!;

const KIND_LABEL = { RATIONALE: "Rationale", OBJECTIVE: "Objective", ASSUMPTION: "Assumption" } as const;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const source = (c: { documentTitle: string; locator: string }[]) => c.map((x) => `${x.documentTitle}, ${x.locator}`).join("; ");

/**
 * Which approved objectives are addressed: by a 100-day plan activity generated from them, or by an approved
 * growth initiative linked to them (milestone 5). Counted by code.
 */
function planFootnote(approved: Assessment["thesis"]): string {
  const objectives = approved.filter((t) => t.kind === "OBJECTIVE");
  const covered = objectives.filter((t) => t.inPlan || t.inGrowth).length;
  if (covered === objectives.length) return `Every objective is addressed by the 100-day plan or an approved growth initiative.`;
  return `${covered} of ${objectives.length} objectives are addressed by the 100-day plan or an approved growth initiative so far.`;
}

function thesisSlide(a: Assessment): SlideContent {
  const s = spec(3);
  const approved = a.thesis.filter((t) => t.status === "APPROVED");
  const pending = a.thesis.some((t) => t.status === "PROPOSED");
  const count = (k: keyof typeof KIND_LABEL) => approved.filter((t) => t.kind === k).length;
  const objectives = count("OBJECTIVE");
  const rows: TableRow[] = approved.map((t) => ({ cells: [KIND_LABEL[t.kind], t.title, t.successMeasure ?? ""], approved: true }));
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    // Conclusion titles appear only once nothing awaits review, so a count can't change under the reader.
    title: objectives > 0 && !pending ? `${plural(objectives, "measurable objective")} ${objectives === 1 ? "rests" : "rest"} on ${plural(count("ASSUMPTION"), "assumption")} that diligence must test` : s.fallbackTitle,
    isDraft: approved.length === 0 || pending,
    values: [],
    periods: [],
    table: {
      columns: ["Type", "Thesis item", "Success measure"],
      widths: [1.8, 5.6, 4.9],
      rows: rows.length ? rows : [{ cells: ["", DRAFT, ""], approved: false }],
      footnote: objectives > 0 ? planFootnote(approved) : undefined,
    },
    notes: ["Sources (approved thesis items only):", ...approved.map((t) => `- ${KIND_LABEL[t.kind]}: ${t.title}. Source: ${source(t.citations)}.`)],
  };
}

function maturitySlide(a: Assessment): SlideContent {
  const s = spec(8);
  const rows = a.maturity.filter((m) => PRIORITY_WORKSTREAMS.includes(m.workstream) || m.approved);
  const table: TableRow[] = rows.map((m) => {
    if (!m.approved) return { cells: [m.name, DRAFT, "", ""], approved: false };
    const cur = m.approved.currentLevel;
    const target = m.approved.targetLevel!;
    const gap = cur === null ? "Unknown" : String(Math.max(0, target - cur));
    return {
      cells: [m.name, `${cur ?? "?"} ${maturityLabel(cur)}`, `${target} ${maturityLabel(target)}`, gap],
      approved: true,
      tone: cur !== null && target - cur >= 2 ? "critical" : undefined,
    };
  });
  const gaps = rows
    .filter((m) => m.approved && m.approved.currentLevel !== null)
    .map((m) => ({ name: m.name, cur: m.approved!.currentLevel!, target: m.approved!.targetLevel!, gap: m.approved!.targetLevel! - m.approved!.currentLevel! }))
    .sort((x, y) => y.gap - x.gap || x.name.localeCompare(y.name));
  const top = gaps[0];
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: top && top.gap > 0 && table.every((r) => r.approved) ? `Largest maturity gap is ${top.name}: from ${maturityLabel(top.cur)} to ${maturityLabel(top.target)}` : s.fallbackTitle,
    isDraft: table.some((r) => !r.approved),
    values: [],
    periods: [],
    table: { columns: ["Function", "Current", "Target", "Gap (levels)"], widths: [4.5, 2.8, 2.8, 2.2], rows: table, footnote: "Current levels rest on evidence; targets are set by the Integration Manager. Functions not shown are Unknown (insufficient evidence)." },
    notes: ["Sources (approved maturity ratings only):", ...rows.filter((m) => m.approved).map((m) => `- ${m.name}: ${m.approved!.rationale} Target reason: ${m.approved!.targetReason}. Source: ${source(m.approved!.citations)}.`)],
  };
}

function riskSlide(a: Assessment): SlideContent {
  const s = spec(9);
  const approved = a.risks.filter((r) => r.status === "APPROVED"); // already sorted: highest score first
  const pending = a.risks.some((r) => r.status === "PROPOSED");
  const high = approved.filter((r) => r.band === "HIGH");
  const shown = approved.slice(0, 8);
  const tone = { HIGH: "critical", MEDIUM: "warning", LOW: "good" } as const;
  let title = s.fallbackTitle;
  if (!pending && high.length > 0) title = `${plural(high.length, "high risk")}, led by: ${high[0].title}`;
  else if (!pending && approved.length > 0) title = `${plural(approved.length, "approved risk")}, none rated high`;
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title,
    isDraft: approved.length === 0 || pending,
    values: [],
    periods: [],
    table: {
      columns: ["Score", "Risk", "Workstream", "Mitigation"],
      widths: [1.3, 4.2, 2.2, 4.6],
      rows: shown.length
        ? shown.map((r) => ({ cells: [`${r.bandLabel} ${r.score}${r.escalate ? " ▲" : ""}`, r.title, workstreamName(r.workstream), r.mitigation], approved: true, tone: tone[r.band] }))
        : [{ cells: ["", DRAFT, "", ""], approved: false }],
      footnote: `Score = likelihood x highest impact (1 to 25). Bands are illustrative, not validated (decision D-12). ▲ = escalate.${approved.length > shown.length ? ` ${approved.length - shown.length} lower-scored risks not shown.` : ""}`,
    },
    notes: ["Sources (approved risks only):", ...approved.map((r) => `- ${r.title}: ${r.formula}. Source: ${source(r.citations)}.`)],
  };
}

function ddSlide(a: Assessment): SlideContent {
  const s = spec(10);
  const c = a.ddCompleteness;
  const rows: TableRow[] = a.ddStarted
    ? a.ddByWorkstream.map((w) => ({
        cells: [w.name, `${w.percent}%`, `${w.complete} of ${w.total}`, String(w.criticalOutstanding), String(w.overdue)],
        approved: true,
        tone: w.criticalOutstanding > 0 ? "warning" : "good",
      }))
    : [{ cells: [DRAFT, "", "", "", ""], approved: false }];
  const critical = a.questions.filter((q) => q.priority === "CRITICAL" && (q.status === "OPEN" || q.status === "ANSWERED"));
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: a.ddStarted ? `Due diligence is ${c.percent}% complete, with ${c.criticalOutstanding} critical ${c.criticalOutstanding === 1 ? "question" : "questions"} outstanding` : s.fallbackTitle,
    isDraft: !a.ddStarted,
    values: [],
    periods: [],
    table: {
      columns: ["Workstream", "Complete", "Questions", "Critical outstanding", "Overdue"],
      widths: [4.3, 1.7, 2.1, 2.3, 1.9],
      rows,
      compact: rows.length > 12, // all 16 workstreams must fit above the footnote
      footnote: "Complete = answer accepted by an Integration Manager or Portfolio Director, or marked not applicable. Calculated by code.",
    },
    notes: ["Outstanding critical questions:", ...critical.map((q) => `- ${q.libraryKey} ${q.text} (${q.status === "OPEN" ? "open" : "answered, awaiting acceptance"})`)],
  };
}

export function buildAssessmentSlides(a: Assessment): SlideContent[] {
  return [thesisSlide(a), maturitySlide(a), riskSlide(a), ddSlide(a)];
}
