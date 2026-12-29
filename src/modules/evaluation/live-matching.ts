import { normaliseForMatch } from "@/modules/knowledge-base/quote";

/**
 * Pairs what a live AI model proposed with the answer key (pnpm eval:brij). Pure functions, no database, no AI.
 *
 * A live model words its titles differently from the key ("CTO plans to leave" / "CTO expects to leave after nine
 * months"), so titles can't be compared directly. Two records are paired when they rest on the same passage of the
 * document. This is a first pass only: a person reads every pair and every leftover before a score is final.
 */
export type Passage = { section: number; quote: string };
export type Matchable = { title: string; workstream?: string | null; evidence: Passage[] };

const STOP = new Set(["and", "the", "for", "with", "its", "of", "a", "an", "to", "in", "on", "is", "are", "was", "be", "by", "or", "not", "no"]);
const words = (text: string) => new Set(normaliseForMatch(text).split(/[^a-z0-9%£.]+/).map((w) => w.replace(/\.+$/, "")).filter((w) => w.length > 1 && !STOP.has(w)));

/** Share of the smaller word set that also appears in the other one (0 to 1). */
export function overlap(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  const [small, large] = x.size <= y.size ? [x, y] : [y, x];
  if (small.size === 0) return 0;
  return [...small].filter((w) => large.has(w)).length / small.size;
}

/** How strongly two records rest on the same passage: 1 if one quote contains the other, otherwise shared words. */
export function passageScore(a: Passage[], b: Passage[]): number {
  let best = 0;
  for (const p of a)
    for (const q of b) {
      if (p.section !== q.section) continue;
      const x = normaliseForMatch(p.quote);
      const y = normaliseForMatch(q.quote);
      best = Math.max(best, x.includes(y) || y.includes(x) ? 1 : overlap(x, y));
    }
  return best;
}

export const SAME_PASSAGE = 0.6;

/** Pair each expected record with at most one proposed record, strongest pairs first. */
export function pairByPassage<E extends Matchable, A extends Matchable>(expected: E[], actual: A[]) {
  const candidates = expected
    .flatMap((e, i) =>
      actual.map((a, j) => {
        const passage = passageScore(e.evidence, a.evidence);
        // Title words and workstream only decide between records that rest on the same passage.
        const score = passage + overlap(e.title, a.title) + (e.workstream && e.workstream === a.workstream ? 0.25 : 0);
        return { i, j, passage, score };
      }),
    )
    .filter((c) => c.passage >= SAME_PASSAGE)
    .sort((x, y) => y.score - x.score);
  const pairs = new Map<number, number>();
  const used = new Set<number>();
  for (const c of candidates) {
    if (pairs.has(c.i) || used.has(c.j)) continue;
    pairs.set(c.i, c.j);
    used.add(c.j);
  }
  return {
    pairs: expected.map((e, i) => ({ expected: e, actual: pairs.has(i) ? actual[pairs.get(i)!] : null })),
    extra: actual.filter((_, j) => !used.has(j)),
  };
}
