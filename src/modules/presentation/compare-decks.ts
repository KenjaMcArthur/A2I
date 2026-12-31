import type { DeckSlide, DeckText } from "./read-pptx";

/**
 * Compares a deck that came back with the copy A2IK sent (decision D-32). Pure code: it only lists differences.
 * It accepts nothing and changes no record; a person decides what to do about each one.
 */
export type DeckChange = {
  slide: number; // 0 is the cover, which has no number
  kind: "changed" | "removed" | "added";
  where: string | null;
  sent: string | null;
  now: string | null;
  figure: boolean; // a number is involved, so it matters more
};
export type DeckComparison = { changes: DeckChange[]; missingSlides: number[]; addedSlides: number };

export function compareDecks(sent: DeckSlide[], returned: DeckSlide[]): DeckComparison {
  const byNumber = new Map<number, DeckSlide>();
  // The cover is the one slide sent without a number. In the returned deck it is the unnumbered slide most like it, or else an unnumbered first slide.
  const cover = sent.find((s) => s.number === null);
  const alike = (s: DeckSlide) => s.texts.filter((t) => cover!.texts.some((c) => c.text === t.text)).length;
  const returnedCover = cover && (returned.filter((s) => s.number === null && alike(s) > 0).sort((a, b) => alike(b) - alike(a))[0] ?? returned.slice(0, 1).find((s) => s.number === null));
  let addedSlides = 0;
  const known = new Set(sent.map((s) => s.number));
  for (const s of returned) {
    if (s === returnedCover) continue;
    // A slide with no A2IK number, an unknown number, or a second copy of a number was added by someone.
    if (s.number === null || !known.has(s.number) || byNumber.has(s.number)) addedSlides++;
    else byNumber.set(s.number, s);
  }
  const changes: DeckChange[] = [];
  const missingSlides: number[] = [];
  for (const s of sent) {
    const now = s === cover ? returnedCover : byNumber.get(s.number!);
    const number = s.number ?? 0;
    if (now) changes.push(...compareTexts(number, s.texts, now.texts));
    else missingSlides.push(number);
  }
  return { changes, missingSlides, addedSlides };
}

const same = (a: DeckText, b: DeckText) => a.text === b.text && a.where === b.where;
const hasNumber = (s: string | null) => /\d/.test(s ?? "");

/**
 * Line up two lists of texts by their longest common run (the method "track changes" tools use), then read what
 * sits between the matching texts: something on both sides was changed, on one side only it was removed or added.
 */
function compareTexts(slide: number, sent: DeckText[], now: DeckText[]): DeckChange[] {
  // common[i][j] = how many texts match between sent from i on and now from j on.
  const common = Array.from({ length: sent.length + 1 }, () => new Uint16Array(now.length + 1));
  for (let i = sent.length - 1; i >= 0; i--)
    for (let j = now.length - 1; j >= 0; j--) common[i][j] = same(sent[i], now[j]) ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);

  const changes: DeckChange[] = [];
  let removed: DeckText[] = [];
  let added: DeckText[] = [];
  const flush = () => {
    for (let k = 0; k < Math.max(removed.length, added.length); k++) {
      const a = removed[k] ?? null;
      const b = added[k] ?? null;
      // Same text under a changed label: the label itself is listed, so don't list its row again.
      if (a && b && a.text === b.text) continue;
      changes.push({
        slide,
        kind: a && b ? "changed" : a ? "removed" : "added",
        where: a ? a.where : b.where,
        sent: a?.text ?? null,
        now: b?.text ?? null,
        figure: hasNumber(a?.text ?? null) || hasNumber(b?.text ?? null),
      });
    }
    removed = [];
    added = [];
  };
  let i = 0;
  let j = 0;
  while (i < sent.length || j < now.length) {
    if (i < sent.length && j < now.length && same(sent[i], now[j])) {
      flush();
      i++;
      j++;
    } else if (j >= now.length || (i < sent.length && common[i + 1][j] >= common[i][j + 1])) removed.push(sent[i++]);
    else added.push(now[j++]);
  }
  flush();
  return changes;
}
