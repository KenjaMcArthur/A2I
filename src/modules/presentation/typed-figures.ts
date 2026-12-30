import type { SlideContent } from "./deck-data";
import { DRAFT } from "./draft";

/**
 * The number check (decision D-37 part 2): ordinary code that compares money and percentages people type on a slide with
 * the approved figures on that slide. It can't judge meaning ("growth is strong"), and it doesn't read numbers written
 * as words ("five million"), so the Portfolio Director still reads the wording before approving.
 */
type Amount = { text: string; value: number; kind: "money" | "percent"; currency: string | null; step: number };

const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+`;
const PATTERN = new RegExp(
  String.raw`(?:(£|\$|€|\b(?:GBP|USD|EUR)\b)\s*)?(${NUMBER})\s?(?:(%|per ?cent(?:age points?)?\b|pp\b)|(million|billion|thousand|mn|bn|m|k)(?![\w&]))?(?:\s?(GBP|USD|EUR|pounds|dollars|euros)\b)?`,
  "gi",
);
const UNITS: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };
const CURRENCY: Record<string, string> = { "£": "£", gbp: "£", pounds: "£", $: "$", usd: "$", dollars: "$", "€": "€", eur: "€", euros: "€" };

/** Every amount of money and percentage in a text. Plain counts, years and dates are left alone. */
export function amountsIn(text: string): Amount[] {
  return [...text.normalize("NFKC").matchAll(PATTERN)].flatMap((m): Amount[] => {
    const [whole, before, digits, percent, unit, after] = m;
    const currency = CURRENCY[(before ?? after ?? "").toLowerCase()] ?? null;
    if (!percent && !unit && !currency) return [];
    const times = unit ? UNITS[unit.toLowerCase()] : 1;
    const decimals = digits.split(".")[1]?.length ?? 0;
    return [{ text: whole.trim(), value: Number(digits.replace(/,/g, "")) * times, kind: percent ? "percent" : "money", currency, step: times / 10 ** decimals }];
  });
}

/** A typed amount may be rounded (£5.2m for £5,200,000), but never so far that it moves the figure by more than 5%. */
function matches(typed: Amount, approved: Amount): boolean {
  if (typed.kind !== approved.kind || (typed.currency && approved.currency && typed.currency !== approved.currency)) return false;
  const gap = Math.abs(typed.value - approved.value);
  return gap <= typed.value * 1e-9 || (gap <= typed.step / 2 + 1e-9 && gap <= approved.value * 0.05);
}

/** An approved figure on a slide, by the name people use to insert it. */
export type Figure = { name: string; display: string; source: string };

/** The approved figures a person can insert: the slide's values and the money and percentages in its table. */
export function slideFigures(slide: SlideContent): Figure[] {
  const tidy = (s: string) => s.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
  const all: Figure[] = [
    ...slide.values.filter((v) => v.approved && v.display !== DRAFT && v.display.length <= 80).map((v) => ({
      name: tidy([v.label, v.period].filter(Boolean).join(", ")),
      display: v.display,
      source: v.calculation ? `Calculated: ${v.calculation}` : v.sources.join("; ") || "An approved record",
    })),
    ...(slide.table?.rows ?? []).filter((r) => r.approved).flatMap((r) =>
      r.cells.flatMap((cell, i) =>
        i > 0 && cell.length <= 60 && amountsIn(cell).length ? [{ name: tidy([r.cells[0], slide.table!.columns[i]].filter(Boolean).join(", ")), display: cell, source: "An approved record; see the sources below" }] : [],
      ),
    ),
  ];
  // Two figures with one name can't be told apart, so neither is offered.
  return all.filter((f) => f.name && all.filter((g) => g.name === f.name).length === 1);
}

/** Puts the approved figures into a text. "{Revenue, FY2025}" becomes "£5,200,000"; a name that isn't there is reported. */
export function fillFigures(text: string, figures: Figure[]): { text: string; missing: string[] } {
  const missing: string[] = [];
  const filled = text.replace(/\{([^{}]*)\}/g, (_, name: string) => {
    const figure = figures.find((f) => f.name === name.trim());
    if (!figure) missing.push(name.trim());
    return figure?.display ?? DRAFT;
  });
  return { text: filled, missing };
}

/** The amounts in a text that match no approved figure on the slide. `builtTitle` is A2IK's own title for it. */
export function unmatchedAmounts(text: string, slide: SlideContent, builtTitle: string): string[] {
  const approved = [
    builtTitle,
    ...slide.values.filter((v) => v.approved).map((v) => v.display),
    ...(slide.table?.rows ?? []).filter((r) => r.approved).flatMap((r) => r.cells),
  ].flatMap(amountsIn);
  return [...new Set(amountsIn(text).filter((a) => !approved.some((b) => matches(a, b))).map((a) => a.text))];
}
