import specsJson from "../../../library/slides/executive-deck.v6.json";
import { costByGroup, type Calculation } from "@/modules/finance";
import { workstreamName } from "@/modules/assessment/library";
import { DRAFT, type SlideContent, type TableRow } from "./deck-data";

/**
 * Value creation slides (milestone 5): 19 Operational budget, 20 Opportunities, 21 Prioritised initiatives,
 * 22 Six-month roadmap (an editable Gantt), 23 Financial scenarios and returns, 24 Consolidated investment.
 * Product rules 3 and 4: every figure comes from src/modules/finance (through the growth module), and only
 * approved opportunities are shown. The slides stay draft until the Portfolio Director has approved the current
 * investment envelope. Everything here is plain code with no AI.
 */
type Spec = { number: number; key: string; fallbackTitle: string };
const SPECS = new Map((specsJson.valueSlides as Spec[]).map((s) => [s.number, s]));
const spec = (n: number) => SPECS.get(n)!;

type Results = { payback: Calculation; roi: Calculation; sixMonth: Calculation; runRate: Calculation } | null;

/** The plain records these slides read. service.ts loads them through the access-checked queries. */
export type ValueSlideInputs = {
  activities: { ref: string; title: string; workstream: string; costGbp: number | null; effortDays: number | null }[];
  opportunities: {
    ref: string;
    title: string;
    status: string;
    typeTitle: string;
    benefitType: "REVENUE" | "COST_SAVING";
    benefitTarget: string;
    countBenefit: boolean;
    link: { kind: string; title: string };
    cases: { scenario: "DOWNSIDE" | "BASE" | "UPSIDE"; basis: string; results: Results }[];
  }[];
  ranking: { ref: string; title: string; status: string; rank: number; score: number; valueScore: number; effortScore: number; rankOverride: number | null }[];
  roadmap: { ref: string; title: string; workstreamName: string; startDay: number; endDay: number; phase: "QUICK_WIN" | "SPANS" | "LATER" }[];
  envelope: {
    contingencyPct: number;
    totals: {
      planOneOff: number;
      growthOneOff: number;
      contingency: number;
      totalInvestment: number;
      recurringCostPerYear: number;
      annualBenefit: number;
      sixMonthBenefit: number;
      runRateEbitda: number;
    } | null;
    approval: { current: boolean; at: Date; by: string } | null;
  };
  margin: { value: number | null; period: string } | null;
};

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const money = (n: number) => gbp.format(n);
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const BASIS_SHORT: Record<string, string> = { MANAGEMENT_ESTIMATE: "Management estimate", ASSUMPTION: "Assumption", ILLUSTRATIVE: "Illustrative" };

const approvedEnvelope = (i: ValueSlideInputs) => i.envelope.approval?.current === true && i.envelope.totals !== null;

function envelopeNote(i: ValueSlideInputs): string {
  const a = i.envelope.approval;
  if (!a) return "The Portfolio Director has not approved the investment envelope yet.";
  if (!a.current) return `The envelope has changed since the Portfolio Director approved it on ${dateFmt.format(a.at)}; it needs approval again.`;
  return `Envelope approved by ${a.by} (Portfolio Director) on ${dateFmt.format(a.at)}.`;
}

function paybackText(c: Calculation): string {
  return c.value === null ? "Not within 36 months" : c.value === 0 ? "No cost" : `Month ${c.value}`;
}

function roiText(c: Calculation): string {
  return c.value === null ? "n/a" : `${c.value}%`;
}

const base = (o: ValueSlideInputs["opportunities"][number]) => o.cases.find((c) => c.scenario === "BASE")?.results ?? null;

function budgetSlide(i: ValueSlideInputs): SlideContent {
  const s = spec(19);
  const ready = approvedEnvelope(i);
  const groups = costByGroup(i.activities.map((a) => ({ group: a.workstream, cost: a.costGbp ?? 0 })));
  const effort = new Map<string, number>();
  for (const a of i.activities) effort.set(a.workstream, (effort.get(a.workstream) ?? 0) + (a.effortDays ?? 0));
  const unestimated = i.activities.filter((a) => a.costGbp === null || a.effortDays === null).length;
  const shown = groups.slice(0, 10);
  // Costs are estimates; they count as approved once the Portfolio Director has approved the envelope that holds them.
  const rows: TableRow[] = shown.map((g) => ({ cells: [workstreamName(g.group), String(g.count), String(effort.get(g.group) ?? 0), money(g.total)], approved: ready }));
  const t = i.envelope.totals;
  if (t && i.activities.length > 0) {
    rows.push({ cells: ["100-day plan one-off costs", String(i.activities.length), "", money(t.planOneOff)], approved: ready, tone: "good" });
  }
  if (rows.length === 0) rows.push({ cells: [DRAFT, "", "", ""], approved: false });
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: ready && t ? `100-day plan budget: ${money(t.planOneOff)} one-off across ${plural(groups.length, "workstream")}` : s.fallbackTitle,
    isDraft: !ready,
    values: [],
    periods: [],
    table: {
      columns: ["Workstream", "Activities", "Effort (person-days)", "One-off cost"],
      widths: [5.2, 1.8, 2.4, 2.9],
      rows,
      footnote: `Effort and cost are illustrative estimates from the activity rules, changed by people where needed; totals worked out by code.${unestimated ? ` ${plural(unestimated, "activity has", "activities have")} no estimate.` : ""} ${envelopeNote(i)}`,
    },
    notes: ["Integration budget by workstream:", ...groups.map((g) => `- ${workstreamName(g.group)}: ${g.count} activities, ${money(g.total)}.`)],
  };
}

function opportunitiesSlide(i: ValueSlideInputs): SlideContent {
  const s = spec(20);
  const approved = i.opportunities.filter((o) => o.status === "APPROVED");
  const waiting = i.opportunities.filter((o) => o.status === "PROPOSED").length;
  const ready = approvedEnvelope(i) && approved.length > 0 && waiting === 0;
  const rows: TableRow[] = approved.slice(0, 9).map((o) => {
    const r = base(o);
    return {
      cells: [
        `${o.ref} ${o.title}`,
        o.typeTitle,
        o.benefitTarget,
        `${o.link.kind}: ${o.link.title}`,
        r ? (o.countBenefit ? money(r.runRate.value ?? 0) : "Counted elsewhere") : DRAFT,
      ],
      approved: r !== null,
    };
  });
  if (rows.length === 0) rows.push({ cells: [DRAFT, "", "", "", ""], approved: false });
  const t = i.envelope.totals;
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: ready && t ? `${plural(approved.length, "approved opportunity", "approved opportunities")} adding ${money(t.runRateEbitda)} a year in run-rate EBITDA` : s.fallbackTitle,
    isDraft: !ready,
    values: [],
    periods: [],
    table: {
      columns: ["Opportunity", "Type", "Benefit from", "Linked to", "Base run-rate EBITDA"],
      widths: [3.6, 2.0, 2.0, 2.9, 1.8],
      rows,
      footnote: `Opportunities are written by the team and approved by the Portfolio Director; figures are estimates, not facts.${waiting ? ` ${plural(waiting, "opportunity awaits", "opportunities await")} a decision.` : ""}${approved.length > 9 ? ` ${approved.length - 9} more not shown.` : ""} ${envelopeNote(i)}`,
    },
    notes: ["Approved opportunities:", ...approved.map((o) => `- ${o.ref} ${o.title} (${o.typeTitle}), benefit from ${o.benefitTarget}; linked to ${o.link.kind.toLowerCase()} "${o.link.title}".`)],
  };
}

function prioritisedSlide(i: ValueSlideInputs): SlideContent {
  const s = spec(21);
  const ranked = i.ranking.filter((r) => r.status === "APPROVED");
  const byRef = new Map(i.opportunities.map((o) => [o.ref, o]));
  const phase = new Map(i.roadmap.map((r) => [r.ref, r]));
  const ready = approvedEnvelope(i) && ranked.length > 0;
  const rows: TableRow[] = ranked.slice(0, 10).map((r, n) => {
    const o = byRef.get(r.ref);
    const b = o ? base(o) : null;
    const p = phase.get(r.ref);
    return {
      cells: [String(n + 1) + (r.rankOverride !== null ? " (pinned)" : ""), `${r.ref} ${r.title}`, String(r.score), `${r.valueScore} / ${r.effortScore}`, b ? paybackText(b.payback) : DRAFT, p ? `Day ${p.startDay + 1} to ${p.endDay + 1}` : ""],
      approved: b !== null,
      tone: n === 0 ? "good" : undefined,
    };
  });
  if (rows.length === 0) rows.push({ cells: [DRAFT, "", "", "", "", ""], approved: false });
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: ready ? `${ranked[0].title} ranks first of ${plural(ranked.length, "initiative")}` : s.fallbackTitle,
    isDraft: !ready,
    values: [],
    periods: [],
    table: {
      columns: ["Rank", "Initiative", "Score", "Value / effort", "Base payback", "Roadmap"],
      widths: [1.3, 4.6, 1.0, 1.6, 1.9, 1.9],
      rows,
      footnote: `Score = 2 × value + speed + thesis alignment + (6 − effort) + (6 − risk), each 1 to 5; weights are illustrative A2IK defaults. A person can pin a rank, with a reason. ${envelopeNote(i)}`,
    },
    notes: ["Prioritised initiatives:", ...ranked.map((r, n) => `- ${n + 1}. ${r.ref} ${r.title}: score ${r.score}${r.rankOverride !== null ? " (rank pinned by a person)" : ""}.`)],
  };
}

function roadmapSlide(i: ValueSlideInputs): SlideContent {
  const s = spec(22);
  const ready = approvedEnvelope(i) && i.roadmap.length > 0;
  const quick = i.roadmap.filter((r) => r.phase === "QUICK_WIN").length;
  const rows = [...i.roadmap].sort((a, b) => a.startDay - b.startDay || a.ref.localeCompare(b.ref)).slice(0, 16);
  return {
    number: s.number,
    key: s.key,
    layout: "gantt",
    title: ready ? `${plural(quick, "quick win")} in the first 100 days and ${plural(i.roadmap.length - quick, "initiative")} running to Day 180` : s.fallbackTitle,
    isDraft: !ready,
    values: [],
    periods: [],
    gantt: {
      fromDay: 0,
      toDay: 179,
      phases: [
        { label: "Days 1 to 100", from: 0, to: 99 },
        { label: "Days 101 to 180", from: 100, to: 179 },
      ],
      rows: rows.map((r) => ({ ref: r.ref, title: r.title, workstream: r.workstreamName, startDay: r.startDay, endDay: r.endDay, priority: r.phase === "QUICK_WIN" ? "NORMAL" : "HIGH" })),
      hidden: i.roadmap.length - rows.length,
      legend: "Purple = quick win, finished within the first 100 days; amber = runs past Day 100. Days count from completion (Day 1).",
      emptyLabel: "Approved initiatives",
    },
    notes: [envelopeNote(i), "Approved initiatives on the six-month roadmap:", ...i.roadmap.map((r) => `- ${r.ref} ${r.title}: Day ${r.startDay + 1} to Day ${r.endDay + 1}.`)],
  };
}

function scenariosSlide(i: ValueSlideInputs): SlideContent {
  const s = spec(23);
  const approved = i.opportunities.filter((o) => o.status === "APPROVED");
  const ready = approvedEnvelope(i) && approved.length > 0;
  const cell = (o: ValueSlideInputs["opportunities"][number], scenario: "DOWNSIDE" | "BASE" | "UPSIDE") => {
    const r = o.cases.find((c) => c.scenario === scenario)?.results;
    return r ? `${paybackText(r.payback)} · ROI ${roiText(r.roi)}` : "Not calculable";
  };
  const rows: TableRow[] = approved.slice(0, 9).map((o) => {
    const b = base(o);
    const basis = [...new Set(o.cases.map((c) => BASIS_SHORT[c.basis] ?? c.basis))].join(", ");
    return { cells: [`${o.ref} ${o.title}`, cell(o, "DOWNSIDE"), cell(o, "BASE"), cell(o, "UPSIDE"), b ? money(b.sixMonth.value ?? 0) : DRAFT, basis], approved: b !== null };
  });
  if (rows.length === 0) rows.push({ cells: [DRAFT, "", "", "", "", ""], approved: false });
  const t = i.envelope.totals;
  const margin = i.margin?.value != null ? ` Revenue benefits use the approved ${i.margin.period} gross margin of ${i.margin.value}%.` : "";
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: ready && t ? `Base case: ${money(t.sixMonthBenefit)} benefit in the first six months, ${money(t.annualBenefit)} a year at run-rate before recurring costs` : s.fallbackTitle,
    isDraft: !ready,
    values: [],
    periods: [],
    table: {
      columns: ["Initiative", "Downside", "Base", "Upside", "Base: first 6 months", "Basis"],
      widths: [3.4, 2.1, 2.1, 2.1, 1.4, 1.2],
      rows,
      footnote: `Payback month and simple three-year ROI (undiscounted) worked out by the tested finance engine from people's estimates.${margin} ${envelopeNote(i)}`,
    },
    notes: ["Scenarios and returns (payback · three-year ROI):", ...approved.map((o) => `- ${o.ref} ${o.title}: downside ${cell(o, "DOWNSIDE")}; base ${cell(o, "BASE")}; upside ${cell(o, "UPSIDE")}.`)],
  };
}

function investmentSlide(i: ValueSlideInputs): SlideContent {
  const s = spec(24);
  const ready = approvedEnvelope(i);
  const t = i.envelope.totals;
  const rows: TableRow[] = t
    ? ([
        { cells: ["100-day plan one-off costs", money(t.planOneOff)], approved: true },
        { cells: ["Growth initiatives one-off costs", money(t.growthOneOff)], approved: true },
        { cells: [`Contingency (${i.envelope.contingencyPct}%)`, money(t.contingency)], approved: true },
        { cells: ["Total investment", money(t.totalInvestment)], approved: true, tone: "good" },
        { cells: ["Recurring cost a year", money(t.recurringCostPerYear)], approved: true },
        { cells: ["Annual benefit at run-rate (EBITDA)", money(t.annualBenefit)], approved: true },
        { cells: ["Benefit in the first six months", money(t.sixMonthBenefit)], approved: true },
        { cells: ["Run-rate EBITDA after recurring costs", money(t.runRateEbitda)], approved: true, tone: "good" },
      ] satisfies TableRow[]).map((r) => ({ ...r, approved: ready }))
    : [{ cells: [DRAFT, ""], approved: false }];
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: ready && t ? `${money(t.totalInvestment)} total investment for ${money(t.runRateEbitda)} a year in run-rate EBITDA` : s.fallbackTitle,
    isDraft: !ready,
    values: [],
    periods: [],
    table: {
      columns: ["", "Amount"],
      widths: [8.3, 4.0],
      rows,
      footnote: `Total investment = (plan one-off costs + growth one-off costs) × (1 + contingency %). Benefits left out after an overlap decision count as zero; their costs still count. ${envelopeNote(i)}`,
    },
    notes: [envelopeNote(i), ...(t ? [`Total investment ${money(t.totalInvestment)}; run-rate EBITDA after recurring costs ${money(t.runRateEbitda)}.`] : ["Totals can't be calculated yet."])],
  };
}

export function buildValueSlides(i: ValueSlideInputs): SlideContent[] {
  return [budgetSlide(i), opportunitiesSlide(i), prioritisedSlide(i), roadmapSlide(i), scenariosSlide(i), investmentSlide(i)];
}
