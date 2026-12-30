import specsJson from "../../../library/slides/executive-deck.v6.json";
import { workstreamName } from "@/modules/assessment/library";
import { AUDIENCES } from "@/modules/people/change-plan";
import { CASE_STATUS_LABELS, CHOICE_LABELS } from "@/modules/investment-case/drift";
import type { CaseForDeck } from "@/modules/investment-case/queries";
import { reviewLabel, TARGET_STATUS_LABELS } from "@/modules/investment-case/reviews";
import type { PeopleForDeck } from "@/modules/people/queries";
import { DRAFT, type SlideContent, type TableRow } from "./deck-data";

/**
 * The last eight slides of the PRD's 27-slide deck (milestone 7 part 1):
 * 7 Product and technology, 13 Value protection, 15 Leadership and change, 18 Dependencies and resources,
 * 25 Management approvals, 26 Success metrics and accountability, 27 Next steps, and 1 Executive summary,
 * which is built last from the other slides (decision D-22).
 * Product rule 4: only approved records are shown; anything still waiting for review is marked as draft.
 * Plain code with no AI, so the same records always give the same slides.
 */
type Spec = {
  number: number;
  key: string;
  fallbackTitle: string;
  workstreams?: string[];
};
const SPECS = new Map(
  (specsJson.closingSlides as Spec[]).map((s) => [s.number, s]),
);
const spec = (n: number) => SPECS.get(n)!;

type Band = "HIGH" | "MEDIUM" | "LOW";
type Approval = { current: boolean; at: Date; by: string } | null;

/** The plain records these slides read. service.ts loads them through the access-checked queries. */
export type ClosingSlideInputs = {
  completion: Date | null;
  findings: {
    workstream: string;
    kind: string;
    title: string;
    detail: string;
    status: string;
  }[];
  /** Sorted highest score first, as getAssessment returns them. */
  risks: {
    workstream: string;
    title: string;
    mitigation: string;
    ownerRole: string | null;
    status: string;
    band: Band;
    bandLabel: string;
    score: number;
    acceptedAt: Date | null;
  }[];
  thesis: {
    kind: string;
    title: string;
    successMeasure: string | null;
    status: string;
    inPlan: boolean;
    inGrowth: boolean;
  }[];
  criticalDdOpen: number;
  activities: {
    ref: string;
    title: string;
    workstream: string;
    startDay: number;
    ownerRole: string | null;
    effortDays: number | null;
    priority: string;
    prerequisites: { ref: string; workstream: string }[];
  }[];
  readiness: {
    title: string;
    critical: boolean;
    status: string;
    ownerRole: string | null;
    dueDay: number;
  }[];
  mandate: { status: string }[];
  tom: { approved: boolean; proposed: boolean }[];
  opportunities: {
    ref: string;
    title: string;
    status: string;
    successMeasure: string;
    workstream: string;
  }[];
  planApproval: Approval;
  envelopeApproval: Approval;
  handoverAck: Approval;
  /** Approved People records, or null when this person can't open the People page. */
  people: PeopleForDeck | null;
  /** The locked investment case, or null when this person is outside the deal team (D-36). */
  investmentCase: CaseForDeck | null;
};

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const plural = (n: number, word: string, many = `${word}s`) =>
  `${n} ${n === 1 ? word : many}`;
const TONE = { HIGH: "critical", MEDIUM: "warning", LOW: "good" } as const;
const MAX_ROWS = 9;

function dayLabel(day: number): string {
  if (day === 0) return "Day 1";
  return day > 0 ? `Day ${day + 1}` : `${-day} days before completion`;
}

function emptyTable(columns: number): TableRow[] {
  return [{ cells: [DRAFT, ...Array(columns - 1).fill("")], approved: false }];
}

/** Approved findings and risks in a set of workstreams, highest risks first. */
function inWorkstreams(i: ClosingSlideInputs, workstreams: string[]) {
  const ws = new Set(workstreams);
  const findings = i.findings.filter((f) => ws.has(f.workstream));
  const risks = i.risks.filter((r) => ws.has(r.workstream));
  return {
    findings: findings.filter((f) => f.status === "APPROVED"),
    risks: risks.filter((r) => r.status === "APPROVED"),
    pending:
      findings.some((f) => f.status === "PROPOSED") ||
      risks.some((r) => r.status === "PROPOSED"),
  };
}

function riskRow(r: ClosingSlideInputs["risks"][number]): TableRow {
  return {
    cells: [
      `${r.bandLabel} ${r.score}`,
      workstreamName(r.workstream),
      r.title,
      r.mitigation,
    ],
    approved: true,
    tone: TONE[r.band],
  };
}

/** Slide 7: approved findings and risks for IT, cyber, product and IP. */
function productSlide(i: ClosingSlideInputs): SlideContent {
  const s = spec(7);
  const { findings, risks, pending } = inWorkstreams(i, s.workstreams!);
  const rows: TableRow[] = [
    ...risks.map(riskRow),
    ...findings.map((f) => ({
      cells: ["Finding", workstreamName(f.workstream), f.title, f.detail],
      approved: true,
    })),
  ];
  let title = s.fallbackTitle;
  if (!pending && risks.length > 0)
    title = `${plural(risks.length, "product and technology risk")}, led by: ${risks[0].title}`;
  else if (!pending && findings.length > 0)
    title = `${plural(findings.length, "product and technology finding")}, no risks recorded`;
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title,
    isDraft: rows.length === 0 || pending,
    values: [],
    periods: [],
    table: {
      columns: ["Score", "Area", "Item", "Detail or mitigation"],
      widths: [1.3, 2.6, 3.8, 4.6],
      rows: rows.length ? rows.slice(0, MAX_ROWS) : emptyTable(4),
      footnote: `Approved findings and risks in ${s.workstreams!.map(workstreamName).join(", ")}.${rows.length > MAX_ROWS ? ` ${rows.length - MAX_ROWS} more in the notes.` : ""}`,
    },
    notes: [
      "All approved items:",
      ...rows.map((r) => `- ${r.cells.join(" | ")}`),
    ],
  };
}

/** Slide 13: approved risks to people, customers, systems, suppliers and continuity (decision D-21). */
function valueProtectionSlide(i: ClosingSlideInputs): SlideContent {
  const s = spec(13);
  const { risks, pending } = inWorkstreams(i, s.workstreams!);
  const rows = risks.map((r) => ({
    ...riskRow(r),
    cells: [
      `${r.bandLabel} ${r.score}`,
      workstreamName(r.workstream),
      r.title,
      `${r.mitigation}${r.ownerRole ? ` (owner: ${r.ownerRole})` : ""}`,
    ],
  }));
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title:
      !pending && risks.length > 0
        ? `Protect value first where it is most at risk: ${risks[0].title}`
        : s.fallbackTitle,
    isDraft: rows.length === 0 || pending,
    values: [],
    periods: [],
    table: {
      columns: ["Score", "What to protect", "Risk", "Mitigation"],
      widths: [1.3, 2.6, 3.8, 4.6],
      rows: rows.length ? rows.slice(0, MAX_ROWS) : emptyTable(4),
      footnote: `Approved risks in ${s.workstreams!.map(workstreamName).join(", ")}. A full value protection register (FR-26) is not built in A2IK yet.`,
    },
    notes: [
      "All approved value protection risks:",
      ...rows.map((r) => `- ${r.cells.join(" | ")}`),
    ],
  };
}

/**
 * Slide 15: approved findings and risks for HR and leadership (decision D-21), plus approved key-role gaps and the
 * approved communication plan (D-34) for people who can open the People page.
 */
function leadershipSlide(i: ClosingSlideInputs): SlideContent {
  const s = spec(15);
  const { findings, risks, pending: assessmentPending } = inWorkstreams(
    i,
    s.workstreams!,
  );
  const gaps = i.people?.gaps ?? [];
  const messages = i.people?.messages ?? [];
  const pending = assessmentPending || (i.people?.pending ?? false);
  const groups: TableRow[][] = [
    gaps.map((g) => ({
      cells: [
        g.critical ? "Critical gap" : "Gap",
        workstreamName(g.workstream),
        g.title,
        g.gaps.join(" "),
      ],
      approved: true,
      tone: g.critical ? ("critical" as const) : ("warning" as const),
    })),
    risks.map(riskRow),
    messages.map((m) => ({
      cells: [
        "Message",
        AUDIENCES[m.audience],
        m.title,
        `${m.date ? dateFmt.format(m.date) : dayLabel(m.day)}, from the ${m.senderRole}`,
      ],
      approved: true,
    })),
    findings.map((f) => ({
      cells: ["Finding", workstreamName(f.workstream), f.title, f.detail],
      approved: true,
    })),
  ];
  const rows = groups.flat();
  // Give every kind of record a place before any one kind fills the slide.
  const first = groups.flatMap((g) => g.slice(0, 2));
  const chosen = new Set(
    [...first, ...rows.filter((r) => !first.includes(r))].slice(0, MAX_ROWS),
  );
  let title = s.fallbackTitle;
  if (!pending && gaps.length > 0)
    title = `Leadership and people: ${plural(gaps.length, "key role")} with a gap to close, led by: ${gaps[0].title}`;
  else if (!pending && risks.length > 0)
    title = `Leadership and people: ${plural(risks.length, "risk")} to manage, led by: ${risks[0].title}`;
  else if (!pending && findings.length > 0)
    title = `Leadership and people: ${plural(findings.length, "finding")}, no risks recorded`;
  const more =
    rows.length > MAX_ROWS
      ? ` ${rows.length - MAX_ROWS} more in the notes.`
      : "";
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title,
    isDraft: rows.length === 0 || pending,
    values: [],
    periods: [],
    table: {
      columns: ["Score or type", "Area", "Item", "Detail or mitigation"],
      widths: [1.5, 2.6, 3.7, 4.5],
      rows: rows.length ? rows.filter((r) => chosen.has(r)) : emptyTable(4),
      footnote: `${
        i.people
          ? "Approved risks, findings, key-role gaps and planned messages. Jobs are named, never people."
          : "Approved findings and risks in HR and leadership. Key roles and the communication plan are left out, because your role can't open the People page."
      }${more}`,
    },
    notes: [
      "All approved items:",
      ...rows.map((r) => `- ${r.cells.join(" | ")}`),
    ],
  };
}

/** Slide 18: effort, ownership and dependencies by workstream, from the 100-day plan. */
function dependenciesSlide(i: ClosingSlideInputs): SlideContent {
  const s = spec(18);
  const approved = i.planApproval?.current === true;
  const byWs = new Map<
    string,
    { activities: number; effort: number; unowned: number; crossIn: number }
  >();
  const cross: string[] = [];
  for (const a of i.activities) {
    const w = byWs.get(a.workstream) ?? {
      activities: 0,
      effort: 0,
      unowned: 0,
      crossIn: 0,
    };
    w.activities += 1;
    w.effort += a.effortDays ?? 0;
    if (!a.ownerRole) w.unowned += 1;
    for (const p of a.prerequisites) {
      if (p.workstream !== a.workstream) {
        w.crossIn += 1;
        cross.push(
          `${a.ref} ${a.title} needs ${p.ref} (${workstreamName(p.workstream)})`,
        );
      }
    }
    byWs.set(a.workstream, w);
  }
  const groups = [...byWs.entries()].sort(
    (x, y) => y[1].effort - x[1].effort || x[0].localeCompare(y[0]),
  );
  const totalEffort = groups.reduce((t, [, w]) => t + w.effort, 0);
  const rows: TableRow[] = groups.map(([ws, w]) => ({
    cells: [
      workstreamName(ws),
      String(w.activities),
      String(w.effort),
      w.unowned ? `${w.unowned} without owner` : "All owned",
      String(w.crossIn),
    ],
    approved: approved,
    tone: w.unowned ? "warning" : undefined,
  }));
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title:
      approved && groups.length > 0
        ? `${totalEffort} person-days across ${plural(groups.length, "workstream")}, with ${plural(cross.length, "cross-workstream dependency", "cross-workstream dependencies")}`
        : s.fallbackTitle,
    isDraft: !approved || groups.length === 0,
    values: [],
    periods: [],
    table: {
      columns: [
        "Workstream",
        "Activities",
        "Effort (person-days)",
        "Ownership",
        "Needs other workstreams",
      ],
      widths: [3.6, 1.6, 2.3, 2.6, 2.2],
      rows: rows.length ? rows.slice(0, MAX_ROWS) : emptyTable(5),
      footnote: `${approved ? "From the approved 100-day plan." : "Draft until the Portfolio Director approves the current 100-day plan."} Effort estimates are illustrative until validated (D-12).`,
    },
    notes: [
      "Cross-workstream dependencies:",
      ...(cross.length ? cross.map((c) => `- ${c}`) : ["- None"]),
    ],
  };
}

function approvalRow(label: string, a: Approval, verb: string): TableRow {
  if (!a) return { cells: [label, `Not yet ${verb}`, ""], approved: false };
  if (!a.current)
    return {
      cells: [
        label,
        `Changed since ${verb} on ${dateFmt.format(a.at)}; needs it again`,
        a.by,
      ],
      approved: false,
    };
  return {
    cells: [
      label,
      `${verb[0].toUpperCase()}${verb.slice(1)} on ${dateFmt.format(a.at)}`,
      a.by,
    ],
    approved: true,
    tone: "good",
  };
}

function countRow(label: string, approved: number, waiting: number): TableRow {
  return {
    cells: [
      label,
      waiting
        ? `${approved} approved, ${waiting} waiting for review`
        : `${approved} approved`,
      "",
    ],
    approved: waiting === 0 && approved > 0,
  };
}

/** The approvals the PRD names, in one list. Used by slides 25, 27 and 1. */
function approvalRows(i: ClosingSlideInputs): TableRow[] {
  const accepted = i.risks.filter((r) => r.acceptedAt);
  return [
    approvalRow("100-day plan", i.planApproval, "approved"),
    approvalRow("Investment envelope", i.envelopeApproval, "approved"),
    approvalRow("M&A handover", i.handoverAck, "acknowledged"),
    countRow(
      "Integration mandate",
      i.mandate.filter((m) => m.status === "APPROVED").length,
      i.mandate.filter((m) => m.status === "PROPOSED").length,
    ),
    countRow(
      "Operating model",
      i.tom.filter((t) => t.approved).length,
      i.tom.filter((t) => t.proposed).length,
    ),
    countRow(
      "Growth initiatives",
      i.opportunities.filter((o) => o.status === "APPROVED").length,
      i.opportunities.filter((o) => o.status === "PROPOSED").length,
    ),
    ...accepted.map((r) => ({
      cells: [
        `Risk accepted: ${r.title}`,
        `Accepted on ${dateFmt.format(r.acceptedAt!)}`,
        "Portfolio Director",
      ],
      approved: true,
    })),
  ];
}

/** Slide 25: management approvals, as recorded. */
function approvalsSlide(i: ClosingSlideInputs): SlideContent {
  const s = spec(25);
  const rows = approvalRows(i);
  const waiting = rows.filter((r) => !r.approved).length;
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title:
      waiting === 0
        ? "Every management approval is in place"
        : `${plural(waiting, "approval")} still ${waiting === 1 ? "needs" : "need"} a decision`,
    isDraft: waiting > 0,
    values: [],
    periods: [],
    table: {
      columns: ["Decision", "Status", "By"],
      widths: [4.2, 5.4, 2.7],
      rows,
      footnote:
        "Read from the approval records; a change after approval needs approval again.",
    },
    notes: rows.map((r) => `- ${r.cells.filter(Boolean).join(": ")}`),
  };
}

/** "2 broken, 1 holding", in the order of the labels. */
function tally<K extends string>(labels: Record<K, string>, found: K[]): string {
  return (Object.keys(labels) as K[])
    .map((k) => [labels[k].toLowerCase(), found.filter((x) => x === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${n} ${label}`)
    .join(", ");
}

/** The investment case block on slide 26: the original case, the position now and the decisions taken (D-36). */
function investmentCaseBlock(c: CaseForDeck | null): { rows: TableRow[]; notes: string[] } {
  const locked = c?.locked;
  if (!locked) return { rows: [], notes: [] };
  const { first, current, assumptions, targets, decisions, toDecide } = locked;
  const count = (kind: string) => first.items.filter((s) => s.kind === kind).length;
  const checked = tally(CASE_STATUS_LABELS, assumptions.map((a) => a.status));
  const reached = tally(TARGET_STATUS_LABELS, targets.map((t) => t.status));
  const director = "Portfolio Director";
  const decided = decisions.map((d) => ({ cells: ["Case decision", d.title, `${CHOICE_LABELS[d.choice]}: ${d.reason}`, director], approved: true }));
  return {
    rows: [
      {
        cells: [
          "Original case",
          `${plural(count("OBJECTIVE"), "objective")} and ${plural(count("ASSUMPTION"), "assumption")}, locked on ${dateFmt.format(first.lockedAt)}`,
          current.version > 1 ? `Now version ${current.version}: ${current.reason}` : "Unchanged since",
          director,
        ],
        approved: true,
      },
      {
        cells: [
          "Position now",
          assumptions.length ? `Assumptions: ${checked}` : "No assumptions in the case",
          targets.length ? `Targets: ${reached}` : "No target numbers set",
          toDecide ? `${plural(toDecide, "point")} to decide` : "Nothing left to decide",
        ],
        approved: true,
        tone: toDecide ? "warning" : undefined,
      },
      ...decided.slice(0, 2),
    ],
    notes: [
      "The original investment case:",
      ...first.items.map((s) => `- ${s.kind === "OBJECTIVE" ? "Objective" : "Assumption"}: ${s.title}`),
      "Position now:",
      ...assumptions.map((a) => `- ${a.title}: ${CASE_STATUS_LABELS[a.status]}. ${a.explanation}`.trim()),
      ...targets.map((t) => `- ${t.title}: ${TARGET_STATUS_LABELS[t.status]}.${t.latest ? ` ${t.explanation} ${reviewLabel(t.latest.day)} review, as of ${dateFmt.format(t.latest.asOf)}. Source: ${t.latest.source}` : ""}`),
      "Decisions taken:",
      ...(decisions.length ? decisions.map((d) => `- ${dateFmt.format(d.decidedAt)}, ${d.title}: ${CHOICE_LABELS[d.choice]}. ${d.reason}`) : ["- None"]),
    ],
  };
}

/** Slide 26: what success looks like and who is accountable, then the investment case for the deal team. */
function metricsSlide(i: ClosingSlideInputs): SlideContent {
  const s = spec(26);
  const objectives = i.thesis.filter((t) => t.kind === "OBJECTIVE");
  const opps = i.opportunities;
  const rows: TableRow[] = [
    ...objectives
      .filter((t) => t.status === "APPROVED")
      .map((t) => ({
        cells: [
          "Objective",
          t.title,
          t.successMeasure ?? "No measure recorded",
          t.inPlan && t.inGrowth
            ? "100-day plan and growth"
            : t.inPlan
              ? "100-day plan"
              : t.inGrowth
                ? "Growth initiative"
                : "Not yet covered",
        ],
        approved: true,
        tone: !t.inPlan && !t.inGrowth ? ("warning" as const) : undefined,
      })),
    ...opps
      .filter((o) => o.status === "APPROVED")
      .map((o) => ({
        cells: [
          `Initiative ${o.ref}`,
          o.title,
          o.successMeasure,
          workstreamName(o.workstream),
        ],
        approved: true,
      })),
  ];
  const pending =
    objectives.some((t) => t.status === "PROPOSED") ||
    opps.some((o) => o.status === "PROPOSED");
  const uncovered = rows.filter((r) => r.cells[3] === "Not yet covered").length;
  const block = investmentCaseBlock(i.investmentCase);
  const caseNote = !i.investmentCase
    ? " The investment case is left out, because it is only for the deal team."
    : !i.investmentCase.locked
      ? " The investment case isn't locked yet."
      : " Then the investment case. People enter the figures behind its targets, with a source.";
  // The case block always has its place; the measures share what is left.
  const shown = rows.slice(0, MAX_ROWS - block.rows.length);
  const more = rows.length > shown.length ? ` ${rows.length - shown.length} more in the notes.` : "";
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title:
      rows.length && !pending
        ? uncovered
          ? `${plural(rows.length, "measure")} of success; ${uncovered} ${uncovered === 1 ? "objective is" : "objectives are"} not yet covered`
          : `${plural(rows.length, "measure")} of success, each with an accountable plan or function`
        : s.fallbackTitle,
    isDraft: rows.length === 0 || pending,
    values: [],
    periods: [],
    table: {
      columns: ["Type", "Outcome", "Success measure", "Accountable"],
      widths: [1.7, 3.9, 4.0, 2.7],
      rows: [...(rows.length ? shown : emptyTable(4)), ...block.rows],
      footnote: `Approved thesis objectives and approved growth initiatives.${more}${caseNote}`,
    },
    notes: ["All measures:", ...rows.map((r) => `- ${r.cells.join(" | ")}`), ...block.notes],
  };
}

/** Slide 27: next steps: decisions waiting, open critical items, then the first plan activities. */
function nextStepsSlide(i: ClosingSlideInputs): SlideContent {
  const s = spec(27);
  const approved = i.planApproval?.current === true;
  const decisions = approvalRows(i)
    .filter((r) => !r.approved && !/^\d+ approved$/.test(r.cells[1])) // "0 approved": nothing to decide yet
    .map((r) => ({
      cells: [
        "Now",
        `Decide: ${r.cells[0]}`,
        r.cells[0] === "M&A handover"
          ? "Integration Manager"
          : "Portfolio Director",
      ],
      approved: true,
    }));
  const dd = i.criticalDdOpen
    ? [
        {
          cells: [
            "Before completion",
            `Close ${plural(i.criticalDdOpen, "critical due diligence question")}`,
            "Integration Manager",
          ],
          approved: true,
          tone: "warning" as const,
        },
      ]
    : [];
  const day1 = i.readiness
    .filter(
      (r) =>
        r.critical && r.status !== "READY" && r.status !== "NOT_APPLICABLE",
    )
    .sort((a, b) => a.dueDay - b.dueDay)
    .map((r) => ({
      cells: [
        dayLabel(r.dueDay),
        `Day 1: ${r.title}`,
        r.ownerRole ?? "Not assigned",
      ],
      approved: true,
      tone: "warning" as const,
    }));
  const first = [...i.activities]
    .sort((a, b) => a.startDay - b.startDay || a.ref.localeCompare(b.ref))
    .slice(0, 4)
    .map((a) => ({
      cells: [
        dayLabel(a.startDay),
        `${a.ref} ${a.title}`,
        a.ownerRole ?? "Not assigned",
      ],
      approved,
    }));
  const rows: TableRow[] = [...decisions, ...dd, ...day1, ...first];
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: rows.length ? `Next: ${rows[0].cells[1]}` : s.fallbackTitle,
    isDraft: rows.length === 0 || !approved,
    values: [],
    periods: [],
    table: {
      columns: ["When", "Next step", "Owner"],
      widths: [2.6, 6.8, 2.9],
      rows: rows.length ? rows.slice(0, MAX_ROWS) : emptyTable(3),
      footnote: approved
        ? "Plan activities from the approved 100-day plan."
        : "Plan activities are draft until the Portfolio Director approves the current 100-day plan.",
    },
    notes: rows.map((r) => `- ${r.cells.join(" | ")}`),
  };
}

/**
 * Slide 1: built last from the finished slides (decision D-22). Headline figures are the approved values on
 * slide 2 and 5; key messages are the titles of slides that are fully approved (their conclusion titles).
 */
export function executiveSummarySlide(others: SlideContent[]): SlideContent {
  const s = spec(1);
  const pick = (number: number, field: string) =>
    others
      .find((x) => x.number === number)
      ?.values.filter((v) => v.fieldKey === field && v.approved)
      .sort((a, b) => (b.period ?? "").localeCompare(a.period ?? ""))[0];
  const headlines = [
    pick(5, "revenue"),
    pick(5, "ebitda"),
    pick(2, "employee_count"),
    pick(2, "customer_count"),
  ].filter((v) => v !== undefined);
  const settled = others.filter(
    (x) => !x.isDraft && x.number !== 25 && x.number !== 27,
  );
  const approvals = others.find((x) => x.number === 25);
  const waiting =
    approvals?.table?.rows.filter((r) => !r.approved).map((r) => r.cells[0]) ??
    [];
  const rows: TableRow[] = [
    ...headlines.map((v) => ({
      cells: [
        "Headline",
        `${v.label}${v.period ? ` ${v.period}` : ""}: ${v.display}`,
      ],
      approved: true,
    })),
    ...settled.map((x) => ({
      cells: [`Slide ${x.number}`, x.title],
      approved: true,
    })),
    ...waiting.map((w) => ({ cells: ["Decision needed", w], approved: false })),
  ];
  const total = others.length;
  return {
    number: s.number,
    key: s.key,
    layout: "table",
    title: `${others.filter((x) => !x.isDraft).length} of ${total} slides fully approved; ${plural(waiting.length, "decision")} waiting`,
    isDraft: others.some((x) => x.isDraft),
    values: [],
    periods: [],
    table: {
      columns: ["", "Summary"],
      widths: [2.2, 10.1],
      rows: rows.length ? rows.slice(0, 12) : emptyTable(2),
      footnote:
        "Built by code from the other slides: approved headline figures and the conclusions of slides with nothing waiting for review.",
    },
    notes: [
      "Summary lines:",
      ...rows.map((r) => `- ${r.cells.join(": ")}`),
      ...(rows.length > 12
        ? [`(${rows.length - 12} lines not shown on the slide.)`]
        : []),
    ],
  };
}

/** Slides 7, 13, 15, 18, 25, 26 and 27. Slide 1 needs every other slide, so service.ts adds it last. */
export function buildClosingSlides(i: ClosingSlideInputs): SlideContent[] {
  return [
    productSlide(i),
    valueProtectionSlide(i),
    leadershipSlide(i),
    dependenciesSlide(i),
    approvalsSlide(i),
    metricsSlide(i),
    nextStepsSlide(i),
  ];
}
