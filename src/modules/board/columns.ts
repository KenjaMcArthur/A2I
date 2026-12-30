import type { ActivityProgress, DdPriority, DdStatus, ReadinessStatus, ReviewRequestStatus } from "@/generated/prisma/enums";

/**
 * The deal board (decision D-31): which column each piece of work belongs in. Pure functions with no database, so
 * every rule can be read and tested on its own (tests/unit/board.test.ts). A column is always worked out from the
 * record's own status and never stored, so the board can't disagree with the page the record lives on.
 */
export const COLUMNS = [
  { key: "TODO", label: "To do" },
  { key: "IN_PROGRESS", label: "In progress" },
  { key: "NEEDS_APPROVAL", label: "Needs approval" },
  { key: "DONE", label: "Done" },
] as const;
export type ColumnKey = (typeof COLUMNS)[number]["key"];

export const CARD_KINDS = [
  { key: "activity", label: "100-day plan" },
  { key: "readiness", label: "Day 1 readiness" },
  { key: "dd", label: "Due diligence" },
  { key: "people", label: "People" },
  { key: "case", label: "Investment case" },
  { key: "review", label: "Review request" },
  { key: "approval", label: "Waiting for a decision" },
] as const;
export type CardKind = (typeof CARD_KINDS)[number]["key"];

export type BoardCard = {
  key: string;
  kind: CardKind;
  title: string;
  detail: string | null;
  column: ColumnKey;
  /** Null for cards that don't belong to one workstream (Day 1 items, grouped approvals, reviews). */
  workstream: string | null;
  /** The named person first, then the job role typed on the record. Empty = nobody set. */
  owners: string[];
  /** True when this person owns it, was asked to review it, or may decide it. */
  mine: boolean;
  critical: boolean;
  blocked: boolean;
  overdue: boolean;
  due: Date | null;
  /** The due day counted from completion (0 = the completion day, "Day 1"). Null when it has no date to count from. */
  day: number | null;
  href: string;
  /** How many records a grouped approval card stands for; 1 for every other card. */
  count: number;
  /** Set only on cards whose owner can be named, and only for people who may name one. */
  assign: { type: "activity" | "readiness"; id: string; ownerId: string | null } | null;
  /** Set only when this person can move the card. Approvals never have it. */
  move: { type: "activity" | "readiness"; id: string; current: string } | null;
};

export function activityColumn(progress: ActivityProgress): ColumnKey {
  if (progress === "DONE") return "DONE";
  return progress === "NOT_STARTED" ? "TODO" : "IN_PROGRESS";
}

/** `resolved` comes from isResolved: ready (with evidence if critical) or not applicable. */
export function readinessColumn(status: ReadinessStatus, resolved: boolean): ColumnKey {
  if (resolved) return "DONE";
  return status === "UNKNOWN" || status === "NOT_STARTED" ? "TODO" : "IN_PROGRESS";
}

export function reviewColumn(status: ReviewRequestStatus): ColumnKey {
  return status === "DONE" ? "DONE" : "TODO";
}

const closed = (s: DdStatus) => s === "ACCEPTED" || s === "NOT_APPLICABLE";

/** One card stands for all of a workstream's questions. An answer waiting to be accepted comes first. */
export function questionsColumn(statuses: DdStatus[]): ColumnKey {
  if (statuses.some((s) => s === "ANSWERED")) return "NEEDS_APPROVAL";
  if (statuses.length > 0 && statuses.every(closed)) return "DONE";
  return statuses.some(closed) ? "IN_PROGRESS" : "TODO";
}

export type QuestionLike = { status: DdStatus; priority: DdPriority; dueDate: Date | null };

/** What a due diligence card says about its questions. */
export function questionsSummary(questions: QuestionLike[]) {
  const open = questions.filter((q) => !closed(q.status));
  const dates = open.flatMap((q) => (q.dueDate ? [q.dueDate] : [])).sort((a, b) => a.getTime() - b.getTime());
  return {
    closed: questions.length - open.length,
    total: questions.length,
    waiting: questions.filter((q) => q.status === "ANSWERED").length,
    criticalOpen: open.filter((q) => q.priority === "CRITICAL").length,
    /** The earliest date on a question that is still open. */
    due: dates[0] ?? null,
  };
}

const dayNumber = (d: Date) => Math.floor(d.getTime() / 86_400_000);

/** Due dates are whole days in UTC: work due today isn't late until tomorrow. */
export function isPast(due: Date | null, today: Date): boolean {
  return due !== null && dayNumber(due) < dayNumber(today);
}

export function daysUntil(date: Date, today: Date): number {
  return dayNumber(date) - dayNumber(today);
}

export type BoardFilter = { workstream?: string; owner?: string; kind?: string; mine?: boolean };

export function filterCards(cards: BoardCard[], f: BoardFilter): BoardCard[] {
  return cards.filter(
    (c) =>
      (!f.workstream || c.workstream === f.workstream) &&
      (!f.owner || c.owners.includes(f.owner)) &&
      (!f.kind || c.kind === f.kind) &&
      (!f.mine || c.mine),
  );
}

/** Trouble first, then the earliest date, then the title. Cards with no date come last. */
export function sortCards(cards: BoardCard[]): BoardCard[] {
  const weight = (c: BoardCard) => (c.blocked ? 4 : 0) + (c.overdue ? 2 : 0) + (c.critical ? 1 : 0);
  return [...cards].sort(
    (a, b) => weight(b) - weight(a) || (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity) || a.title.localeCompare(b.title, "en"),
  );
}

/** The counts on the Summary tab. Every number comes from the cards this person can see. */
export function summariseCards(cards: BoardCard[]) {
  const open = cards.filter((c) => c.column !== "DONE");
  const plan = cards.filter((c) => c.kind === "activity");
  const names = [...new Set(cards.flatMap((c) => (c.workstream ? [c.workstream] : [])))].sort();
  return {
    planTotal: plan.length,
    planDone: plan.filter((c) => c.column === "DONE").length,
    waiting: cards.filter((c) => c.column === "NEEDS_APPROVAL").reduce((n, c) => n + c.count, 0),
    troubled: open.filter((c) => c.blocked || c.overdue).length,
    /** Blocked, overdue or critical work that isn't finished. */
    attention: sortCards(open.filter((c) => c.blocked || c.overdue || c.critical)),
    workstreams: names.map((workstream) => {
      const own = cards.filter((c) => c.workstream === workstream);
      const inColumn = (k: ColumnKey) => own.filter((c) => c.column === k).length;
      return {
        workstream,
        todo: inColumn("TODO"),
        inProgress: inColumn("IN_PROGRESS"),
        needsApproval: inColumn("NEEDS_APPROVAL"),
        done: inColumn("DONE"),
        troubled: own.filter((c) => c.column !== "DONE" && (c.blocked || c.overdue)).length,
      };
    }),
  };
}

/** The board's groups of rows, top to bottom. Like the columns, a group is worked out each time and never stored. */
export const GROUPS = [
  { key: "DECISIONS", label: "Waiting for approval" },
  { key: "UP_TO_DAY_1", label: "Up to Day 1" },
  { key: "DAYS_1_TO_30", label: "Days 1 to 30" },
  { key: "AFTER_DAY_30", label: "After Day 30" },
  { key: "NO_DATE", label: "No date yet" },
  { key: "DONE", label: "Done" },
] as const;
export type GroupKey = (typeof GROUPS)[number]["key"];

export function groupOf(card: Pick<BoardCard, "column" | "kind" | "day">): GroupKey {
  if (card.column === "DONE") return "DONE";
  if (card.column === "NEEDS_APPROVAL") return "DECISIONS";
  if (card.day === null) return card.kind === "dd" ? "UP_TO_DAY_1" : "NO_DATE"; // due diligence belongs before completion
  if (card.day <= 0) return "UP_TO_DAY_1";
  return card.day <= 30 ? "DAYS_1_TO_30" : "AFTER_DAY_30";
}

type HeadlineFacts = { codeName: string; paused: string | null; daysToCompletion: number | null; troubled: number; decisions: number };

/** The two sentences that open the Summary tab. Written by code from the same counts as the figures above them. */
export function dealHeadline(f: HeadlineFacts): { headline: string; next: string } {
  const next = f.decisions === 0 ? "No decision is waiting for you." : f.decisions === 1 ? "One decision is waiting for you." : `${f.decisions} decisions are waiting for you.`;
  if (f.paused) return { headline: `${f.codeName} is ${f.paused}`, next };
  const days = f.daysToCompletion;
  const where =
    days === null ? "has no completion date yet" : days > 0 ? `is ${days} ${days === 1 ? "day" : "days"} from Day 1` : days === 0 ? "is on Day 1 today" : `is on Day ${1 - days}`;
  const trouble = f.troubled === 0 ? "with nothing overdue or blocked" : `with ${f.troubled} ${f.troubled === 1 ? "piece" : "pieces"} of work overdue or blocked`;
  return { headline: `${f.codeName} ${where}, ${trouble}`, next };
}
