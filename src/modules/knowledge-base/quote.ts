/**
 * Quote verification (decision D-04): the core check that keeps the AI honest.
 *
 * The AI says "this fact comes from page 4, and here are the exact words". We confirm those words
 * really are on page 4 of the stored text. PDF text has line breaks in the middle of sentences and
 * sometimes curly quotes or different dashes, so both sides are normalised before comparing.
 * Nothing else is forgiven: a changed number or word fails the check.
 */
export function normaliseForMatch(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function quoteAppearsIn(quote: string, pageText: string): boolean {
  const q = normaliseForMatch(quote);
  if (q.length < 3) return false;
  return normaliseForMatch(pageText).includes(q);
}

/** Positions of the quote in the original page text, for highlighting. Null if not found. */
export function findQuoteRange(quote: string, pageText: string): { start: number; end: number } | null {
  // Build a normalised copy of the page while remembering where each character came from.
  const map: number[] = [];
  let normalised = "";
  let lastWasSpace = true;
  for (let i = 0; i < pageText.length; i++) {
    const ch = normaliseForMatch(pageText[i] === "\n" ? " " : pageText[i]) || " ";
    if (ch === " ") {
      if (lastWasSpace) continue;
      lastWasSpace = true;
    } else lastWasSpace = false;
    normalised += ch;
    for (let k = 0; k < ch.length; k++) map.push(i);
  }
  const q = normaliseForMatch(quote);
  const at = normalised.indexOf(q);
  if (at < 0 || q.length === 0) return null;
  return { start: map[at], end: map[at + q.length - 1] + 1 };
}

/** Split page text into plain and highlighted pieces, one highlight per quote found (overlaps merged). */
export function highlightSegments(pageText: string, quotes: string[]): { text: string; highlighted: boolean }[] {
  const ranges = quotes
    .map((q) => findQuoteRange(q, pageText))
    .filter((r): r is { start: number; end: number } => r !== null)
    .sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  const pieces: { text: string; highlighted: boolean }[] = [];
  let at = 0;
  for (const r of merged) {
    if (r.start > at) pieces.push({ text: pageText.slice(at, r.start), highlighted: false });
    pieces.push({ text: pageText.slice(r.start, r.end), highlighted: true });
    at = r.end;
  }
  if (at < pageText.length) pieces.push({ text: pageText.slice(at), highlighted: false });
  return pieces;
}
