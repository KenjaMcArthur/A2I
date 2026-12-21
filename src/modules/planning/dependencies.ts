/**
 * Dependency and schedule checks for the plan (PRD section 5: "detect invalid/circular dependencies and
 * schedule conflicts"). Pure functions, tested in tests/unit/planning.test.ts.
 *
 * An edge means "dependent can't start until prerequisite has finished".
 */
export type Edge = { dependentId: string; prerequisiteId: string };
export type Timed = { id: string; startDay: number; durationDays: number };

/** Would adding this edge create a loop (A needs B needs ... needs A)? Self-dependency counts as a loop. */
export function wouldCreateCycle(edges: Edge[], dependentId: string, prerequisiteId: string): boolean {
  if (dependentId === prerequisiteId) return true;
  // A loop appears if the prerequisite already (directly or indirectly) depends on the dependent.
  const needs = new Map<string, string[]>();
  for (const e of edges) needs.set(e.dependentId, [...(needs.get(e.dependentId) ?? []), e.prerequisiteId]);
  const seen = new Set<string>();
  const stack = [prerequisiteId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === dependentId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(needs.get(id) ?? []));
  }
  return false;
}

/** The last day an activity runs (a 1-day activity starting on day 5 ends on day 5). */
export function endDay(a: Timed): number {
  return a.startDay + Math.max(1, a.durationDays) - 1;
}

export type Conflict = { dependentId: string; prerequisiteId: string; startsOn: number; prerequisiteEnds: number };

/** Activities that start on or before the day their prerequisite ends. */
export function scheduleConflicts(activities: Timed[], edges: Edge[]): Conflict[] {
  const byId = new Map(activities.map((a) => [a.id, a]));
  const out: Conflict[] = [];
  for (const e of edges) {
    const dep = byId.get(e.dependentId);
    const pre = byId.get(e.prerequisiteId);
    if (!dep || !pre) continue;
    if (dep.startDay <= endDay(pre)) out.push({ dependentId: dep.id, prerequisiteId: pre.id, startsOn: dep.startDay, prerequisiteEnds: endDay(pre) });
  }
  return out;
}

/** The calendar date of a plan day, given the completion date (day 0). Uses UTC to avoid time-zone shifts. */
export function dayToDate(completion: Date, day: number): Date {
  const d = new Date(Date.UTC(completion.getUTCFullYear(), completion.getUTCMonth(), completion.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + day);
  return d;
}
