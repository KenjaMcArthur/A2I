import planJson from "../../../library/people/change-plan.v1.json";
import type { AcquisitionRole, ChangeDifficulty, MessageAudience, MessageStatus } from "@/generated/prisma/enums";
import { dayToDate } from "@/modules/planning/dependencies";

/** Rules for the communication and change plan (D-34, FR-24). Plain code: no AI and no database. */
export const TEAMS = planJson.teams as { key: string; name: string }[];
export const STATEMENTS = planJson.statements as { key: string; text: string }[];
export const CHECK_IN_DAYS = planJson.checkInDays as number[];
/** With fewer answers than this, a total could show what one person thinks. */
export const MIN_RESPONSES = planJson.minimumResponses;

export const AUDIENCES: Record<MessageAudience, string> = {
  EMPLOYEES: "Employees of the acquired company",
  LEADERS: "Leaders of the acquired company",
  GROUP: "Our own staff",
  CUSTOMERS: "Customers",
  SUPPLIERS: "Suppliers",
};
export const DIFFICULTIES: Record<ChangeDifficulty, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High" };

export const teamName = (key: string) => TEAMS.find((t) => t.key === key)?.name ?? key;

/** Day 1 is the completion date itself, so "Day 30" is 29 days after it. */
export const checkInOffset = (day: number) => day - 1;

/** Everything said up to and on Day 1 is the Portfolio Director's to approve. Later messages can also be approved by the Integration Manager. */
export function messageApprovers(day: number): AcquisitionRole[] {
  return day <= 0 ? ["PORTFOLIO_DIRECTOR"] : ["PORTFOLIO_DIRECTOR", "INTEGRATION_MANAGER"];
}

/** Two people always look at a message: whoever did the HR check can't also approve it. */
export function mayApproveMessage(m: { day: number; status: MessageStatus; hrCheckedById: string | null }, role: AcquisitionRole, userId: string): boolean {
  return m.status === "CHECKED" && m.hrCheckedById !== userId && messageApprovers(m.day).includes(role);
}

/** Employees must hear before customers and suppliers. Returns one warning for each message out of order. */
export function orderWarnings(messages: { id: string; audience: MessageAudience; day: number }[]): Map<string, string> {
  const staff = messages.filter((m) => m.audience === "EMPLOYEES").map((m) => m.day);
  const first = staff.length ? Math.min(...staff) : null;
  const warnings = new Map<string, string>();
  for (const m of messages) {
    if (m.audience !== "CUSTOMERS" && m.audience !== "SUPPLIERS") continue;
    const who = AUDIENCES[m.audience];
    if (first === null) warnings.set(m.id, `${who} would hear, but no message to employees is planned.`);
    else if (m.day < first) warnings.set(m.id, `${who} would hear before employees.`);
    else if (m.day === first) warnings.set(m.id, `${who} hear on the same day as employees. Make sure employees hear first.`);
  }
  return warnings;
}

const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** The calendar month once there is a completion date; 30-day blocks from completion until then. */
function monthOf(day: number, completion: Date | null): { order: number; label: string } {
  if (completion) {
    const d = dayToDate(completion, day);
    return { order: d.getUTCFullYear() * 12 + d.getUTCMonth(), label: monthFmt.format(d) };
  }
  const block = Math.floor(day / 30);
  return { order: block, label: block >= 0 ? `month ${block + 1} after completion` : `month ${-block} before completion` };
}

export type BusyTeam = { team: string; month: string; changes: string[] };

/** Teams that face more than one change in the same month, earliest first. */
export function busyTeams(changes: { title: string; teams: string[]; startDay: number }[], completion: Date | null): BusyTeam[] {
  const groups = new Map<string, BusyTeam & { order: number }>();
  for (const c of changes) {
    const { order, label } = monthOf(c.startDay, completion);
    for (const team of new Set(c.teams)) {
      const key = `${order}|${team}`;
      const g = groups.get(key) ?? { team: teamName(team), month: label, changes: [], order };
      g.changes.push(c.title);
      groups.set(key, g);
    }
  }
  return [...groups.values()]
    .filter((g) => g.changes.length > 1)
    .sort((a, b) => a.order - b.order || a.team.localeCompare(b.team))
    .map(({ team, month, changes: titles }) => ({ team, month, changes: titles }));
}

export type StatementTotals = { agree: number; neutral: number; disagree: number };
export type CheckInTotals = Record<string, StatementTotals>;

/** What is wrong with typed-in totals, or null. Every statement's answers must add up to the number of people who answered. */
export function checkInProblem(responses: number, totals: CheckInTotals): string | null {
  if (!Number.isInteger(responses) || responses < MIN_RESPONSES) return `Enter at least ${MIN_RESPONSES} answers. With fewer, a total could show what one person thinks.`;
  for (const s of STATEMENTS) {
    const t = totals[s.key];
    if (!t || [t.agree, t.neutral, t.disagree].some((n) => !Number.isInteger(n) || n < 0)) return `Enter whole numbers for "${s.text}"`;
    const sum = t.agree + t.neutral + t.disagree;
    if (sum !== responses) return `The answers to "${s.text}" add up to ${sum}, not ${responses}.`;
  }
  return null;
}

/** Share of people who agree with each statement, with the change in points since the check-in before. */
export function checkInTrend(checkIns: { day: number; responses: number; totals: CheckInTotals }[]) {
  const sorted = [...checkIns].sort((a, b) => a.day - b.day);
  const share = (c: (typeof sorted)[number], key: string) => Math.round((100 * c.totals[key].agree) / c.responses);
  return STATEMENTS.map((s) => ({
    ...s,
    results: sorted.map((c, i) => ({ day: c.day, agree: share(c, s.key), change: i === 0 ? null : share(c, s.key) - share(sorted[i - 1], s.key) })),
  }));
}
