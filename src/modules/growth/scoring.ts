/**
 * Prioritisation and overlap checks for growth initiatives. Pure functions, unit tested in tests/unit/growth.test.ts.
 * The weights are illustrative A2IK defaults (decision D-12), shown on the page so anyone can check a score.
 */
export type Scores = { valueScore: number; effortScore: number; speedScore: number; riskScore: number; alignmentScore: number };

export const PRIORITY_FORMULA = "2 × value + speed + thesis alignment + (6 - effort) + (6 - risk); each input 1 to 5, so 6 to 30";

const SCORE_KEYS = ["valueScore", "effortScore", "speedScore", "riskScore", "alignmentScore"] as const;

export function checkScores(s: Scores) {
  for (const k of SCORE_KEYS) {
    const v = s[k];
    if (!Number.isInteger(v) || v < 1 || v > 5) throw new RangeError(`${k} must be a whole number from 1 to 5.`);
  }
}

/** Higher is better. Value counts double; effort and risk count against. */
export function priorityScore(s: Scores): number {
  checkScores(s);
  return 2 * s.valueScore + s.speedScore + s.alignmentScore + (6 - s.effortScore) + (6 - s.riskScore);
}

/**
 * Order initiatives by score (ties by reference). A person can pin an initiative to a rank (1 = top), with a
 * reason; pinned items are placed at their rank and the rest fill the other places in score order.
 */
export function rankInitiatives<T extends Scores & { ref: string; rankOverride: number | null }>(items: T[]): (T & { score: number; rank: number })[] {
  const scored = items.map((i) => ({ ...i, score: priorityScore(i) }));
  const byScore = (a: (typeof scored)[number], b: (typeof scored)[number]) => b.score - a.score || a.ref.localeCompare(b.ref);
  const free = scored.filter((i) => i.rankOverride === null).sort(byScore);
  const pinned = scored.filter((i) => i.rankOverride !== null).sort((a, b) => a.rankOverride! - b.rankOverride! || byScore(a, b));
  const order: typeof scored = [];
  for (let place = 1; order.length < scored.length; place++) {
    const pin = pinned[0] && pinned[0].rankOverride! <= place ? pinned.shift() : undefined;
    order.push(pin ?? free.shift() ?? pinned.shift()!);
  }
  return order.map((i, n) => ({ ...i, rank: n + 1 }));
}

/** "Legacy customers " and "legacy  customers" are the same target. */
export const normaliseTarget = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");

export type OverlapItem = { id: string; ref: string; title: string; benefitType: string; benefitTarget: string; countBenefit: boolean; overlapNote: string | null };

/**
 * Initiatives claiming the same kind of benefit from the same customer group or cost line could count the same
 * money twice. Each group needs a person's decision: leave a benefit out of the totals, or record why the
 * benefits are separate. A group is resolved once every member has a note or all but one are left out.
 */
export function findOverlaps<T extends OverlapItem>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const i of items) {
    const key = `${i.benefitType}|${normaliseTarget(i.benefitTarget)}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => ({
      benefitType: g[0].benefitType,
      target: g[0].benefitTarget.trim(),
      items: g,
      resolved: g.filter((i) => i.countBenefit).length <= 1 || g.every((i) => !!i.overlapNote?.trim()),
    }));
}
