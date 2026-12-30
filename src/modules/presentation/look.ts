import { contrast, mix, readable } from "./colour-maths";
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
};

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
  figure: string; // headline figures
  good: string;
  warning: string;
  warningSolid: string;
  warningInk: string;
  critical: string;
  info: string;
};

export type Look = {
  key: string;
  name: string;
  fonts: { heading: string; body: string };
  colours: LookColours;
  frame: Frame;
  art: Art[];
  /** Set when the slides go inside an uploaded template: the layout they use. Then `art` is only for the screen. */
  layoutPart?: string;
};

/** Red, amber and green keep their meaning in every theme; on a dark page a lighter shade is used so they can be read. */
export function statusColours(page: string) {
  return {
    good: readable(page, [COLOURS.good, "5FD0A5"]),
    warning: readable(page, [COLOURS.warning, "FFC35C"]),
    critical: readable(page, [COLOURS.critical, "FF8A9A"]),
    info: contrast(COLOURS.info, page) >= 3 ? COLOURS.info : "A79DFF",
    warningSolid: COLOURS["warning-solid"],
    warningInk: COLOURS["warning-ink"],
  };
}

/** Work out the quieter colours from the few a theme states, always readable on its page. */
export function lookColours(base: { page: string; ink: string; accent: string; accent2: string }): LookColours {
  const page = base.page;
  const ink = readable(page, [base.ink, "1A1A1A", "FFFFFF"]);
  const surface = mix(page, base.accent, 0.05);
  return {
    page,
    ink,
    muted: readable(surface, [mix(ink, page, 0.32), ink]),
    line: mix(page, ink, 0.14),
    surface,
    tint: mix(page, base.accent, 0.1),
    accent: base.accent,
    accentInk: readable(base.accent, ["FFFFFF", "1A1A1A"]),
    accent2: base.accent2,
    figure: readable(surface, [base.accent, ink]),
    ...statusColours(page),
  };
}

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
