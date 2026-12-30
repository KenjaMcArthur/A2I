import { BAND, standardFrame, type Art, type Frame, type Look, type LookColours } from "./look";

/** What A2IK keeps from reading an uploaded template (read-template.ts), and the look it gives. Also used in the browser. */
export type TemplateLayout = { part: string; name: string; frame: Frame; art: Art[]; notShown: number };
export type TemplateReading = {
  version: 1;
  fonts: { heading: string; body: string };
  colours: LookColours;
  band: { fill: string; ink: string };
  scale: number; // the template's slide width compared with A2IK's
  pictures: { part: string; type: string }[];
  layouts: TemplateLayout[]; // the usable ones; the first is the one A2IK suggests
  whyNotFull: string | null;
};

/** The look for one layout of the template, or for its colours and fonts alone. */
export function templateLook(name: string, r: TemplateReading, layoutPart: string | null): Look {
  const layout = r.layouts.find((l) => l.part === layoutPart) ?? r.layouts[0];
  const base = { key: "template", name, fonts: r.fonts, colours: r.colours };
  if (!layout) return { ...base, frame: standardFrame(r.band.ink, r.band.ink), art: [{ kind: "rect", box: BAND, fill: r.band.fill, line: null }] };
  return { ...base, frame: layout.frame, art: layout.art, layoutPart: layout.part };
}
