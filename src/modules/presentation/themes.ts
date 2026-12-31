import { COLOURS } from "./colours";
import { BAND, lookColours, plainTable, standardFrame, type Look } from "./look";

/**
 * The standard themes (decision D-37). To change one, edit its line below. Every font comes with Windows or Office.
 * tests/unit/themes.test.ts fails if a change makes any text hard to read.
 */
type Theme = { key: string; name: string; font: string; band: string; bandInk: string; marker: string; rule: string | null; ink: string; accent: string; accent2: string };

const THEMES: Theme[] = [
  { key: "a2ik", name: "A2IK plum", font: "Calibri", band: COLOURS.bar, bandInk: "FFFFFF", marker: COLOURS.highlight, rule: null, ink: COLOURS.ink, accent: COLOURS.primary, accent2: COLOURS["group-2"] },
  { key: "boardroom", name: "Boardroom blue", font: "Georgia", band: "16324F", bandInk: "FFFFFF", marker: "F0C36D", rule: "C58B2A", ink: "1B2733", accent: "1F5F99", accent2: "C58B2A" },
  { key: "clean", name: "Clean white", font: "Arial", band: "FFFFFF", bandInk: "1A1A1A", marker: "666666", rule: "1A1A1A", ink: "1A1A1A", accent: "333333", accent2: "D4351C" },
  { key: "slate", name: "Slate and coral", font: "Segoe UI", band: "37474F", bandInk: "FFFFFF", marker: "FFB8A8", rule: "C64A32", ink: "263238", accent: "C64A32", accent2: "37474F" },
];

export const DEFAULT_THEME = "a2ik";

function toLook(t: Theme): Look {
  const worked = lookColours({ page: "FFFFFF", ink: t.ink, accent: t.accent, accent2: t.accent2 });
  // A2IK's own theme keeps the app's exact colours instead of worked-out ones.
  const colours = t.key === DEFAULT_THEME ? { ...worked, muted: COLOURS["ink-muted"], line: COLOURS.line, surface: COLOURS.surface, tint: COLOURS.tint, figure: COLOURS.link } : worked;
  return {
    key: t.key,
    name: t.name,
    fonts: { heading: t.font, body: t.font },
    colours,
    table: plainTable(colours),
    frame: standardFrame(t.bandInk, t.marker),
    art: [
      { kind: "rect", box: BAND, fill: t.band, line: null },
      ...(t.rule ? [{ kind: "rect" as const, box: { ...BAND, y: BAND.h - 0.05, h: 0.05 }, fill: t.rule, line: null }] : []),
    ],
  };
}

export const STANDARD_LOOKS: Look[] = THEMES.map(toLook);
export const standardLook = (key: string): Look | undefined => STANDARD_LOOKS.find((l) => l.key === key);
export const defaultLook = (): Look => standardLook(DEFAULT_THEME)!;
