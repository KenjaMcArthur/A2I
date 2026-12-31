import { contrast, mix, readable, visible } from "./colour-maths";
import { COLOURS } from "./colours";

/**
 * A "look" is everything about a deck that isn't its words: colours, fonts, where things sit and what is drawn behind
 * them (decision D-37). A standard theme (themes.ts) and an uploaded template (read-template.ts) both become a look,
 * so the slide on screen and the PowerPoint file are drawn from the same description (draw-slide.ts).
 * All positions are inches on a slide 13.333 wide and 7.5 high.
 */
export const SLIDE_W = 13.333;
export const SLIDE_H = 7.5;

export type Box = { x: number; y: number; w: number; h: number };

/** Something drawn behind the words. `picture` is the number of a picture inside the uploaded template. */
export type Art =
  | { kind: "rect" | "ellipse"; box: Box; fill: string | null; line: string | null }
  | { kind: "picture"; box: Box; picture: number }
  | { kind: "text"; box: Box; text: string; size: number; colour: string; bold: boolean; align: "left" | "center" | "right" };

export type Frame = {
  title: Box & { size: number; colour: string; bold: boolean; align: "left" | "center" | "right"; valign: "top" | "middle" | "bottom" };
  /** "PROJECT ATLAS · SLIDE 5" */
  marker: Box & { colour: string };
  /** The amber "Draft: data pending" label. */
  badge: Box;
  content: Box;
  footnote: Box;
  footer: Box;
  /** A plain block behind the words, when a template has a picture or shape there that would make them hard to read. */
  panel?: Box;
  /** A template's two-column layout: where the table and the chart go. */
  columns?: [Box, Box];
  /** The template's own boxes for the small print and the slide number. Without them A2IK places those itself. */
  ownFooter?: BoxStyle;
  ownNumber?: BoxStyle;
  /** Only on a cover. */
  subtitle?: BoxStyle;
};

/** A box for words together with the text style the template gives it. */
export type BoxStyle = Box & { size: number; colour: string; bold: boolean; align: "left" | "center" | "right"; valign: "top" | "middle" | "bottom" };

/** How a table is painted. In a template this is the template's own table style, named by `id`. */
export type TableLook = {
  id?: string;
  /** Words whose colour the table style doesn't give, or gives too faintly to read, so each cell states it. */
  stated?: { heading: boolean; rows: boolean };
  heading: { fill: string | null; ink: string };
  /** The rows below the heading: every other one starts with `band`. */
  band: string | null;
  fill: string | null;
  line: string;
  colours: Pick<LookColours, "ink" | "muted" | "good" | "warning" | "critical">; // readable on the rows
};

/** The kinds of page a template can have a layout for. */
export type LayoutUse = "content" | "two" | "plain" | "cover";
/** The template's boxes ("placeholders") that A2IK fills. */
export type Slot = "title" | "subtitle" | "content" | "left" | "right" | "footer" | "number";
/** How PowerPoint names a box on a layout. */
export type SlotRef = { type: string | null; idx: string | null };
/** A colour written as "the template's accent 1, 40% lighter", so it follows the template. */
export type ThemeColour = { name: string; mod?: number; off?: number };

export type LookColours = {
  page: string;
  ink: string;
  muted: string;
  line: string;
  surface: string;
  tint: string;
  accent: string; // table headings, first chart series
  accentInk: string; // text on the accent
  accent2: string; // second chart series
  bars: [string, string]; // the chart: the two accents, darker or lighter where they would be faint on the page
  figure: string; // headline figures
  good: string;
  warning: string;
  warningSolid: string;
  warningInk: string;
  critical: string;
  info: string;
  criticalBar: string; // the red of a roadmap bar, which must look red; words need the more readable "critical"
};

export type Look = {
  key: string;
  name: string;
  fonts: { heading: string; body: string };
  colours: LookColours;
  frame: Frame;
  art: Art[];
  table: TableLook;
  /** Set when the slides go inside an uploaded template. Then `art` is only for the screen. */
  layout?: { part: string; slots: Partial<Record<Slot, SlotRef>>; links: Record<string, ThemeColour> };
  /** One look for each kind of slide, because a template has a layout for each (see lookFor). */
  uses?: Partial<Record<LayoutUse, Look>>;
};
export const lookForUse = (look: Look, use: LayoutUse): Look => look.uses?.[use] ?? look;

/** Red, amber and green keep their meaning in every theme; the shade changes with what is behind it, so they can be read. */
export const statusInk = (behind: string | string[]) => ({
  good: readable(behind, [COLOURS.good, "0B4F3A", "5FD0A5", "A6EBCF"]),
  warning: readable(behind, [COLOURS.warning, "6B3E00", "FFC35C", "FFE0A8"]),
  critical: readable(behind, [COLOURS.critical, "8A0F25", "FF8A9A", "FFC9D0"]),
});
export function statusColours(page: string) {
  return {
    ...statusInk(page),
    info: contrast(COLOURS.info, page) >= 3 ? COLOURS.info : "A79DFF",
    criticalBar: readable(page, [COLOURS.critical, "FF5A6A", "FF8A9A"], 2),
    warningSolid: COLOURS["warning-solid"],
    warningInk: COLOURS["warning-ink"],
  };
}

/**
 * Work out the quieter colours from the few a theme states, always readable on its page. On a dark page the areas are
 * a little lighter than the page itself, because a mix with the accent would turn grey, and thin lines need more light.
 */
export function lookColours(base: { page: string; ink: string; accent: string; accent2: string }): LookColours {
  const page = base.page;
  const ink = readable(page, [base.ink, "1A1A1A", "FFFFFF"]);
  const dark = contrast(ink, "FFFFFF") < 2;
  const surface = dark ? mix(page, ink, 0.07) : mix(page, base.accent, 0.05);
  return {
    page,
    ink,
    muted: readable(surface, [mix(ink, page, 0.32), ink]),
    line: mix(page, ink, dark ? 0.35 : 0.14),
    surface,
    tint: dark ? mix(page, ink, 0.14) : mix(page, base.accent, 0.1),
    accent: base.accent,
    accentInk: readable(base.accent, ["FFFFFF", "1A1A1A"]),
    accent2: base.accent2,
    bars: [visible(base.accent, page, ink), visible(base.accent2, page, ink)],
    figure: readable(surface, [base.accent, ink]),
    ...statusColours(page),
  };
}

/** A2IK's own table: a heading in the accent colour, and lines instead of coloured rows. */
export const plainTable = (c: LookColours): TableLook => ({ heading: { fill: c.accent, ink: c.accentInk }, band: null, fill: null, line: c.line, colours: c });

/** The arrangement A2IK has always used: a band across the top, the content below it and small print at the foot. */
export function standardFrame(titleColour: string, markerColour: string): Frame {
  return {
    title: { x: 0.6, y: 0.4, w: 12.1, h: 0.65, size: 22, colour: titleColour, bold: true, align: "left", valign: "middle" },
    marker: { x: 0.6, y: 0.12, w: 9, h: 0.3, colour: markerColour },
    badge: { x: 10.3, y: 0.12, w: 2.5, h: 0.3 },
    content: { x: 0.5, y: 1.45, w: 12.3, h: 4.95 },
    footnote: { x: 0.6, y: 6.6, w: 12.1, h: 0.4 },
    footer: { x: 0.6, y: 7.05, w: 12.1, h: 0.3 },
  };
}
export const BAND: Box = { x: 0, y: 0, w: SLIDE_W, h: 1.15 };
