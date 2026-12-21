import type { CorpusItem } from "./corpus";

/**
 * Evidence search for Ask A2IK (decision D-15): plain keyword matching, no AI and no vector database.
 *
 * Each record scores one point per distinct question word it contains (two if the word is in its title),
 * and approved records rank above raw document passages when scores tie. Words are compared after
 * lower-casing and trimming common endings ("risks" matches "risk", "retained" matches "retain").
 * It is deliberately simple and predictable: what you see is exactly what matched.
 */
const STOP_WORDS = new Set(
  "a an and are as at be been by can could do does for from has have how i in is it its of on or our should that the their them there these they this to was we were what when where which who why will with would you your about any much many most more atlas company business".split(" "),
);

export function terms(text: string): string[] {
  const words = text.toLowerCase().normalize("NFKD").match(/[a-z0-9]+/g) ?? [];
  return [...new Set(words.filter((w) => w.length > 1 && !STOP_WORDS.has(w)).map(stem))];
}

/** A very small stemmer: enough for "risks"/"risk", "founders"/"founder", "retention"/"retain". */
export function stem(word: string): string {
  for (const ending of ["ations", "ation", "ention", "ing", "ies", "ed", "es", "s"]) {
    if (word.length >= ending.length + 3 && word.endsWith(ending)) {
      if (ending === "ies") return word.slice(0, -3) + "y";
      if (ending === "ention") return word.slice(0, -6) + "ain"; // retention -> retain
      return word.slice(0, -ending.length);
    }
  }
  return word;
}

const KIND_RANK: Record<CorpusItem["kind"], number> = { risk: 0, finding: 1, fact: 2, thesis: 3, maturity: 4, dd: 5, passage: 6 };

export type SearchHit = CorpusItem & { score: number; matched: string[] };

export function searchCorpus(question: string, corpus: CorpusItem[], limit = 6): SearchHit[] {
  const q = terms(question);
  if (q.length === 0) return [];
  const hits: SearchHit[] = [];
  for (const item of corpus) {
    const body = new Set(terms(item.text));
    const title = new Set(terms(item.title));
    const matched = q.filter((t) => body.has(t) || title.has(t));
    if (matched.length === 0) continue;
    const score = matched.reduce((s, t) => s + (title.has(t) ? 2 : 1), 0);
    hits.push({ ...item, score, matched });
  }
  return hits.sort((a, b) => b.score - a.score || KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.title.localeCompare(b.title)).slice(0, limit);
}
