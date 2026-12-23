import specsJson from "../../../library/slides/executive-deck.v5.json";
import { workstreamName } from "@/modules/assessment/library";
import { dayToDate } from "@/modules/planning/dependencies";
import { PHASES, TOM_APPROACHES } from "@/modules/planning/library";
import { READINESS_STATUSES } from "@/modules/planning/readiness";
import { DRAFT, type SlideContent, type TableRow } from "./deck-data";

/**
 * Integration slides (milestone 4): 4 Milestones and commitments, 11 Integration mandate, 12 Target operating
 * model, 14 Day 1 readiness, 16 100-day roadmap (an editable Gantt) and 17 Workstream priorities.
 * Product rule 4: only approved mandate items and operating model decisions, validated obligations and
 * readiness statuses recorded by people are used. Slides 16 and 17 show the plan, so they stay draft until the
 * Portfolio Director has approved the current version of it. Everything here is plain code with no AI.
 */
type Spec = { number: number; key: string; fallbackTitle: string };
const SPECS = new Map((specsJson.integrationSlides as Spec[]).map((s) => [s.number, s]));
const spec = (n: number) => SPECS.get(n)!;

/** The plain records these slides read. service.ts loads them through the access-checked queries. */
export type IntegrationSlideInputs = {
  completion: Date | null;
  mandate: { kind: "MANDATORY" | "EXPECTATION"; workstream: string; text: string; status: string }[];
  tom: { workstream: string; name: string; approved: { approach: string; decisionRights: string; reportingLine: string; rationale: string } | null; proposed: unknown }[];
  activities: { ref: string; title: string; workstream: string; startDay: number; endDay: number; priority: string; mandatory: boolean; ownerRole: string | null }[];
  obligations: {
    kind: "CONDITION_PRECEDENT" | "PRE_CLOSE" | "POST_CLOSE" | "COMMITMENT";
    title: string;
    status: string;
    dueDay: number | null;
    deadlineText: string | null;
    ownerRole: string | null;
    discretionary: boolean;
    citations: { documentTitle: string; locator: string }[];
  }[];
  readiness: { title: string; critical: boolean; status: string; ownerRole: string | null; dueDay: number; evidence: string | null; statusReason: string | null }[];
  planApproval: { current: boolean; at: Date; by: string } | null;
};

/** The Gantt drawn on slide 16, in days from completion (Day 1 = day 0). */
export type GanttContent = {
  fromDay: number;
  toDay: number;
  phases: { label: string; from: number; to: number }[];
  rows: { ref: string; title: string; workstream: string; startDay: number; endDay: number; priority: string }[];
  hidden: number;
  /** Legend under the chart; the 100-day plan's priority legend when absent. */
  legend?: string;
  /** What the empty chart says is missing ("Activities" when absent). */
  emptyLabel?: string;
};

export const GANTT_MAX_ROWS = 16;
const GANTT_FROM = -30;
const GANTT_TO = 100;

const KIND_LABEL = { CONDITION_PRECEDENT: "Condition to completion", PRE_CLOSE: "Before completion", POST_CLOSE: "After completion", COMMITMENT: "Commitment" } as const;
const STATUS_LABEL = new Map(READINESS_STATUSES.map((s) => [s.key as string, s.label]));
const APPROACH_LABEL = new Map(TOM_APPROACHES.map((a) => [a.key as string, a.label]));
const PRIORITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, NORMAL: 2 };
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const source = (c: { documentTitle: string; locator: string }[]) => c.map((x) => `${x.documentTitle}, ${x.locator}`).join("; ") || "no citation";

/** "Day 30" relative to completion, plus the calendar date when completion is known. */
export function dayLabel(day: number, completion: Date | null): string {
  const rel = day === 0 ? "Day 1" : day < 0 ? `${plural(-day, "day")} before completion` : `Day ${day}`;
  return completion ? `${dateFmt.format(dayToDate(completion, day))} (${rel})` : rel;
}

function milestonesSlide(i: IntegrationSlideInputs): SlideContent {
  const s = spec(4);
  const validated = i.obligations.filter((o) => o.status === "APPROVED");
  const pending = i.obligations.some((o) => o.status === "PROPOSED");
  const ordered = [...validated].sort((a, b) => (a.dueDay ?? 9999) - (b.dueDay ?? 9999) || a.title.localeCompare(b.title));
  const shown = ordered.slice(0, 9);
  const rows: TableRow[] = [
    i.completion
      ? { cells: [dayLabel(0, i.completion), "Completion and Day 1", "Deal milestone", "Portfolio Director"], approved: true, tone: "good" }
      : { cells: [DRAFT, "Completion and Day 1", "Deal milestone", ""], approved: false },
    ...shown.map((o): TableRow => ({
      cells: [o.dueDay === null ? (o.deadlineText ?? "No fixed date") : dayLabel(o.dueDay, i.completion), o.title, `${KIND_LABEL[o.kind]}${o.discretionary ? " (discretionary)" : ""}`, o.ownerRole ?? "Not assigned"],
      approved: true,
      tone: o.kind === "CONDITION_PRECEDENT" ? "critical" : undefined,
    })),
  ];
  if (validated.length === 0) rows.push({ cells: ["", DRAFT, "", ""], approved: false });
  const ready = i.completion !== null && validated.length > 0 && !pending;
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: ready ? `Completion expected ${dateFmt.format(i.completion!)}, with ${plural(validated.length, "validated contractual obligation")}` : s.fallbackTitle,
    isDraft: !ready,
    values: [],
    periods: [],
    table: {
      columns: ["When", "Milestone or obligation", "Type", "Owner"],
      widths: [3.0, 5.1, 2.4, 1.8],
      rows,
      footnote: `Obligations are drafted from the sale agreement and validated by a person; dates are worked out by code from the completion date.${ordered.length > shown.length ? ` ${ordered.length - shown.length} later obligations not shown.` : ""}`,
    },
    notes: ["Sources (validated obligations only):", ...validated.map((o) => `- ${o.title}: ${o.deadlineText ?? "no deadline stated"}. Source: ${source(o.citations)}.`)],
  };
}

function mandateSlide(i: IntegrationSlideInputs): SlideContent {
  const s = spec(11);
  const approved = i.mandate.filter((m) => m.status === "APPROVED");
  const pending = i.mandate.some((m) => m.status === "PROPOSED");
  const mandatory = approved.filter((m) => m.kind === "MANDATORY").length;
  const rows: TableRow[] = approved
    .sort((a, b) => a.kind.localeCompare(b.kind))
    .map((m) => ({ cells: [m.kind === "MANDATORY" ? "Mandatory" : "Expectation", workstreamName(m.workstream), m.text], approved: true, tone: m.kind === "MANDATORY" ? "critical" : undefined }));
  const ready = approved.length > 0 && !pending;
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: ready ? `${plural(mandatory, "mandatory requirement")} and ${plural(approved.length - mandatory, "expectation")}, approved by the Portfolio Director` : s.fallbackTitle,
    isDraft: !ready,
    values: [],
    periods: [],
    table: {
      columns: ["Type", "Workstream", "Requirement"],
      widths: [1.8, 3.0, 7.5],
      rows: rows.length ? rows : [{ cells: ["", "", DRAFT], approved: false }],
      footnote: "Mandatory items must be met; expectations describe how the group works with the business. Only items the Portfolio Director approved are shown.",
    },
    notes: ["Approved mandate items:", ...approved.map((m) => `- ${m.kind === "MANDATORY" ? "Mandatory" : "Expectation"} (${workstreamName(m.workstream)}): ${m.text}`)],
  };
}

function tomSlide(i: IntegrationSlideInputs): SlideContent {
  const s = spec(12);
  const approved = i.tom.filter((t) => t.approved);
  const pending = i.tom.some((t) => t.proposed);
  const counts = TOM_APPROACHES.map((a) => ({ label: a.label.toLowerCase(), n: approved.filter((t) => t.approved!.approach === a.key).length })).filter((c) => c.n > 0);
  const rows: TableRow[] = approved.map((t) => ({
    cells: [t.name, APPROACH_LABEL.get(t.approved!.approach) ?? t.approved!.approach, t.approved!.decisionRights, t.approved!.reportingLine],
    approved: true,
    tone: t.approved!.approach === "ALIGN" ? "warning" : undefined,
  }));
  const ready = approved.length > 0 && !pending;
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: ready ? `Operating model agreed for ${plural(approved.length, "function")}: ${counts.map((c) => `${c.n} ${c.label}`).join(", ")}` : s.fallbackTitle,
    isDraft: !ready,
    values: [],
    periods: [],
    table: {
      columns: ["Function", "Approach", "Decision rights", "Reporting line"],
      widths: [3.0, 1.5, 4.6, 3.2],
      rows: rows.length ? rows : [{ cells: [DRAFT, "", "", ""], approved: false }],
      footnote: `Retain = the business runs it; Align = adopt the group standard; Develop = build local capability; Assess = decide within 60 days. ${i.tom.length - approved.length} functions have no approved decision yet.`,
    },
    notes: ["Approved operating model decisions:", ...approved.map((t) => `- ${t.name}: ${APPROACH_LABEL.get(t.approved!.approach)}. ${t.approved!.rationale}`)],
  };
}

function day1Slide(i: IntegrationSlideInputs): SlideContent {
  const s = spec(14);
  const items = i.readiness;
  const resolved = (x: (typeof items)[number]) => (x.status === "READY" && (!x.critical || !!x.evidence?.trim())) || x.status === "NOT_APPLICABLE";
  const criticalOpen = items.filter((x) => x.critical && !resolved(x));
  const unknown = items.some((x) => x.status === "UNKNOWN");
  const ordered = [...items].sort((a, b) => Number(b.critical) - Number(a.critical) || Number(resolved(a)) - Number(resolved(b)) || a.dueDay - b.dueDay);
  const shown = ordered.slice(0, 11);
  const rows: TableRow[] = shown.map((x) => ({
    cells: [`${STATUS_LABEL.get(x.status) ?? x.status}`, `${x.title}${x.critical ? " (critical)" : ""}`, x.ownerRole ?? "Not assigned", dayLabel(x.dueDay, i.completion)],
    approved: x.status !== "UNKNOWN",
    tone: resolved(x) ? "good" : x.status === "BLOCKED" || x.critical ? "critical" : "warning",
  }));
  const done = items.filter(resolved).length;
  let title = s.fallbackTitle;
  if (items.length && !unknown) title = criticalOpen.length ? `${done} of ${items.length} Day 1 items ready; ${plural(criticalOpen.length, "critical item")} still open` : `All ${plural(items.filter((x) => x.critical).length, "critical Day 1 item")} ready`;
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title,
    isDraft: items.length === 0 || unknown,
    values: [],
    periods: [],
    table: {
      columns: ["Status", "Day 1 item", "Owner", "Due"],
      widths: [1.6, 5.4, 2.1, 3.2],
      rows: rows.length ? rows : [{ cells: ["", DRAFT, "", ""], approved: false }],
      footnote: `A critical item counts as ready only with evidence recorded, or when marked not applicable with a reason.${ordered.length > shown.length ? ` ${ordered.length - shown.length} more items not shown.` : ""}`,
    },
    notes: ["Day 1 readiness, as recorded by the team:", ...items.map((x) => `- ${x.title}: ${STATUS_LABEL.get(x.status)}.${x.evidence ? ` Evidence: ${x.evidence}.` : ""}${x.statusReason ? ` Reason: ${x.statusReason}.` : ""}`)],
  };
}

function approvalNote(i: IntegrationSlideInputs): string {
  if (!i.planApproval) return "The 100-day plan has not been approved by the Portfolio Director yet.";
  if (!i.planApproval.current) return `The plan has changed since the Portfolio Director approved it on ${dateFmt.format(i.planApproval.at)}; it needs approval again.`;
  return `Approved by ${i.planApproval.by} (Portfolio Director) on ${dateFmt.format(i.planApproval.at)}.`;
}

/** Pick the activities drawn on the Gantt: critical first, then high, then the rest, shown in start order. */
export function ganttRows(activities: IntegrationSlideInputs["activities"], max = GANTT_MAX_ROWS) {
  const chosen = [...activities]
    .sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3) || a.startDay - b.startDay || a.ref.localeCompare(b.ref))
    .slice(0, max)
    .sort((a, b) => a.startDay - b.startDay || a.ref.localeCompare(b.ref));
  return { rows: chosen, hidden: activities.length - chosen.length };
}

function roadmapSlide(i: IntegrationSlideInputs): SlideContent {
  const s = spec(16);
  const approved = i.planApproval?.current === true;
  const { rows, hidden } = ganttRows(i.activities);
  const critical = i.activities.filter((a) => a.priority === "CRITICAL").length;
  return {
    number: s.number,
    key: s.key,
    layout: "gantt",
    title: approved ? `100-day plan: ${plural(i.activities.length, "activity", "activities")}, ${critical} critical, approved by the Portfolio Director` : s.fallbackTitle,
    isDraft: !approved,
    values: [],
    periods: [],
    gantt: {
      fromDay: GANTT_FROM,
      toDay: GANTT_TO,
      phases: PHASES.map((p) => ({ label: p.label, from: p.from, to: p.to })),
      rows: rows.map((a) => ({ ref: a.ref, title: a.title, workstream: workstreamName(a.workstream), startDay: a.startDay, endDay: a.endDay, priority: a.priority })),
      hidden,
    },
    notes: [
      approvalNote(i),
      i.completion ? `Day 1 (completion) is ${dateFmt.format(i.completion)}. Bars run from each activity's start to its end, in days from completion.` : "The completion date is not set, so bars are shown in days from completion.",
      `${hidden > 0 ? `${hidden} lower-priority activities are not drawn; ` : ""}the full plan is in A2IK under Integration.`,
    ],
  };
}

function prioritiesSlide(i: IntegrationSlideInputs): SlideContent {
  const s = spec(17);
  const approved = i.planApproval?.current === true;
  const byWs = new Map<string, IntegrationSlideInputs["activities"]>();
  for (const a of i.activities) byWs.set(a.workstream, [...(byWs.get(a.workstream) ?? []), a]);
  const tomOf = new Map(i.tom.map((t) => [t.workstream, t.approved?.approach ?? null]));
  const groups = [...byWs.entries()]
    .map(([ws, list]) => {
      const sorted = [...list].sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3) || a.endDay - b.endDay);
      return { ws, name: workstreamName(ws), count: list.length, critical: list.filter((a) => a.priority === "CRITICAL").length, top: sorted[0] };
    })
    .sort((a, b) => b.critical - a.critical || b.count - a.count || a.name.localeCompare(b.name));
  const shown = groups.slice(0, 10);
  const rows: TableRow[] = shown.map((g) => ({
    cells: [g.name, String(g.critical), String(g.count), APPROACH_LABEL.get(tomOf.get(g.ws) ?? "") ?? "Not decided", `${g.top.title} (by ${dayLabel(g.top.endDay, null)})`],
    approved: true,
    tone: g.critical > 0 ? "critical" : undefined,
  }));
  const lead = groups[0];
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: approved && lead && lead.critical > 0 ? `${lead.name} leads the plan with ${plural(lead.critical, "critical activity", "critical activities")}` : s.fallbackTitle,
    isDraft: !approved,
    values: [],
    periods: [],
    table: {
      columns: ["Workstream", "Critical", "Activities", "Approach", "First priority"],
      widths: [2.8, 1.1, 1.2, 1.5, 5.7],
      rows: rows.length ? rows : [{ cells: [DRAFT, "", "", "", ""], approved: false }],
      footnote: `Counts are worked out by code from the plan. ${approvalNote(i)}${groups.length > shown.length ? ` ${groups.length - shown.length} more workstreams not shown.` : ""}`,
    },
    notes: ["Workstream priorities:", ...groups.map((g) => `- ${g.name}: ${g.count} activities, ${g.critical} critical. First priority: ${g.top.ref} ${g.top.title}.`)],
  };
}

export function buildIntegrationSlides(i: IntegrationSlideInputs): SlideContent[] {
  return [milestonesSlide(i), mandateSlide(i), tomSlide(i), day1Slide(i), roadmapSlide(i), prioritiesSlide(i)];
}
