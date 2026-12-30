/**
 * The gap check for key roles (D-34). Plain code, no AI and no database. It rates the gap in a role, never the
 * person in it.
 */
export type RoleForGaps = { critical: boolean; vacant: boolean; standIn: string | null; leavesAfterMonths: number | null; handoverMonths: number | null };

const months = (n: number) => `${n} month${n === 1 ? "" : "s"}`;

/** What is wrong, in words. Empty means no gap. */
export function roleGaps(r: RoleForGaps): string[] {
  const gaps: string[] = [];
  if (r.critical && !r.standIn) gaps.push(r.vacant ? "The role is vacant and nobody covers it." : "Nobody is named to stand in.");
  if (r.leavesAfterMonths !== null && r.handoverMonths !== null && r.leavesAfterMonths < r.handoverMonths) {
    gaps.push(`The holder expects to leave after ${months(r.leavesAfterMonths)}, but a handover needs ${months(r.handoverMonths)}.`);
  }
  return gaps;
}

/** The same gaps for slide 15, without saying that the holder may leave. */
export function slideGaps(r: RoleForGaps): string[] {
  return roleGaps(r).map((g) => (g.startsWith("The holder expects") ? "The handover needs more time than there is." : g));
}

/** The timing a person needs to know even when there is no gap yet. */
export function handoverNote(r: RoleForGaps): string | null {
  if (r.leavesAfterMonths === null) return null;
  if (r.handoverMonths === null) return "How long a handover needs isn't recorded, so the leaving date can't be checked.";
  const latest = r.leavesAfterMonths - r.handoverMonths;
  if (latest < 0) return null; // already a gap
  return latest === 0 ? "The handover must start on Day 1." : `The handover must start within ${months(latest)} of completion.`;
}
