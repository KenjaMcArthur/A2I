import { BAND, plainTable, standardFrame, type Art, type Frame, type LayoutUse, type Look, type LookColours, type Slot, type SlotRef, type TableLook, type ThemeColour } from "./look";

/** What A2IK keeps from reading an uploaded template (read-template.ts), and the look it gives. Also used in the browser. */
export type TemplateLayout = {
  part: string;
  name: string;
  master: number; // which of the template's designs it belongs to; each has its own fonts and colours
  frame: Frame;
  art: Art[];
  notShown: number;
  slots: Partial<Record<Slot, SlotRef>>;
  /** What the layout is made for, and how many of its boxes would stay empty (fewer is a better match). */
  fits: Partial<Record<LayoutUse, number>>;
  clutter: number; // how much of the design lies behind the words; 0 is clear space
  fonts: { heading: string; body: string };
  colours: LookColours;
  table: TableLook;
  links: Record<string, ThemeColour>;
};
/** Goes up when A2IK reads more from a template, so that ones uploaded before are read again. */
export const READING_VERSION = 2;
export type TemplateReading = {
  version: typeof READING_VERSION;
  fonts: { heading: string; body: string };
  colours: LookColours;
  band: { fill: string; ink: string };
  scale: number; // the template's slide width compared with A2IK's
  pictures: { part: string; type: string }[];
  layouts: TemplateLayout[]; // the usable ones, in the template's own order
  whyNotFull: string | null;
};

/** What to try when a template has no layout made for a kind of slide. A deck without a title page has no cover. */
const NEXT_BEST: Record<LayoutUse, LayoutUse[]> = { content: ["content", "plain", "two"], two: ["two", "content", "plain"], plain: ["plain", "content", "two"], cover: ["cover"] };

/**
 * Pure: the layout for each kind of slide, by fixed rules. It prefers a layout made for the job, with no boxes left
 * empty and clear space for the words, from the same design as the other slides.
 */
export function matchLayouts(layouts: TemplateLayout[]): Partial<Record<LayoutUse, TemplateLayout>> {
  const best = (use: LayoutUse, master?: number) => {
    for (const fit of NEXT_BEST[use]) {
      const cost = (l: TemplateLayout) => l.fits[fit]! * 2 + (l.frame.panel ? 2 : 0) + Math.min(3, l.clutter * 3) + (master !== undefined && l.master !== master ? 1 : 0);
      const found = layouts.filter((l) => l.fits[fit] !== undefined).sort((a, b) => cost(a) - cost(b))[0]; // equal ones keep the template's order
      if (found) return found;
    }
  };
  const content = best("content");
  const others = (["two", "plain", "cover"] as const).map((use) => [use, best(use, content?.master)] as const);
  return Object.fromEntries([["content", content] as const, ...others].filter(([, layout]) => layout));
}

/** The look of a deck in this template: one for each kind of slide, or its colours and fonts alone. */
export function templateLook(name: string, r: TemplateReading): Look {
  const base = { key: "template", name };
  const uses = Object.fromEntries(
    Object.entries(matchLayouts(r.layouts)).map(([use, l]): [string, Look] => {
      return [use, { ...base, fonts: l.fonts, colours: l.colours, table: l.table, frame: l.frame, art: l.art, layout: { part: l.part, slots: l.slots, links: l.links } }];
    }),
  ) as Look["uses"];
  if (uses?.content) return { ...uses.content, uses };
  return { ...base, fonts: r.fonts, colours: r.colours, table: plainTable(r.colours), frame: standardFrame(r.band.ink, r.band.ink), art: [{ kind: "rect", box: BAND, fill: r.band.fill, line: null }] };
}
