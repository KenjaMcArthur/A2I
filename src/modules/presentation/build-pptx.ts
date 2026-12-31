import PptxGenJS from "pptxgenjs";
import { sourcesSlides } from "./canva-slides";
import { DECK_VERSION, type SlideContent, type SlideValue } from "./deck-data";
import { chartShapes, drawCover, drawSlide, lookFor, type Cover, type Shape } from "./draw-slide";
import { putIntoTemplate, shapeMark, type PlacedSlide } from "./into-template";
import { SLIDE_H, SLIDE_W, type Box, type Look } from "./look";
import { defaultLook } from "./themes";

/**
 * Writes the executive deck as an editable PowerPoint file with PptxGenJS (MIT licence).
 * What goes where is decided in draw-slide.ts; this file only turns those shapes into native PowerPoint text, tables
 * and charts, so they can be edited after export. Each slide's speaker notes list where every figure came from.
 */

/**
 * versionLabel: "Approved version 2" or "Not an approved version" (milestone 7 part 2).
 * ref: this copy's reference, printed in the footer and the file's properties so a returned deck can be recognised.
 */
type DeckInfo = { codeName: string; generatedAt: Date; generatedBy: string; versionLabel?: string; ref?: string };

/** How the slides look. With `template`, they go inside that PowerPoint file; `scale` is its size against A2IK's. */
export type DeckStyle = { look: Look; template?: { file: Uint8Array; scale: number } };

const footer = (info: DeckInfo) =>
  `Synthetic data · Approved records only · ${DECK_VERSION}${info.versionLabel ? ` · ${info.versionLabel}` : ""} · Generated ${info.generatedAt.toISOString().slice(0, 10)} by ${info.generatedBy}${info.ref ? ` · ${info.ref}` : ""}`;

/** A template's own footer is often narrow. The date is on the cover, and who made the file is in the audit trail. */
const shortFooter = (info: DeckInfo) => ["Synthetic data", "Approved records only", info.versionLabel, info.ref].filter(Boolean).join(" · ");

function notes(values: SlideValue[]): string {
  return [
    "Sources (approved records only):",
    ...values.map((v) => {
      const where = v.approved && v.sources.length ? v.sources.join("; ") : "no approved record";
      const calc = v.calculation ? ` Calculated: ${v.calculation}.` : "";
      return `- ${v.label}${v.period ? ` (${v.period})` : ""}: ${v.display}. Source: ${where}.${calc}`;
    }),
  ].join("\n");
}
/** Where every figure on a slide came from. Locked: people can add notes above it, never change it. */
export const slideSources = (content: SlideContent) => (content.notes ? content.notes.join("\n") : notes(content.values));
export const slideNotes = (content: SlideContent) => [content.ownNotes, slideSources(content)].filter(Boolean).join("\n\n");

/** The words on the cover: the deal's name and what the file is. No figures, because nobody approves them here. */
export const coverWords = (info: { codeName: string; versionLabel?: string; generatedAt?: Date }): Cover => ({
  title: info.codeName,
  subtitle: ["Executive deck", [info.versionLabel, info.generatedAt?.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })].filter(Boolean).join(" · "), "Synthetic data"].filter(Boolean).join("\n"),
});

/** Paints one shape. `s` is the slide size compared with A2IK's own 13.333 by 7.5 inches. */
function paint(slide: PptxGenJS.Slide, shape: Shape, look: Look, s: number, forCanva: boolean, name?: string) {
  const at = (b: Box) => ({ x: b.x * s, y: b.y * s, w: b.w * s, h: b.h * s });
  const font = (title?: boolean) => (title ? look.fonts.heading : look.fonts.body);
  switch (shape.kind) {
    case "rect":
      slide.addShape(shape.round ? "roundRect" : "rect", {
        ...at(shape.box), fill: { color: shape.fill }, line: { color: shape.line ?? shape.fill, width: shape.line ? 0.75 : 0 }, ...(shape.round ? { rectRadius: 0.12 * s } : {}),
      });
      return;
    case "line":
      slide.addShape("line", { ...at(shape.box), line: { color: shape.colour, width: shape.width, ...(shape.dashed ? { dashType: "dash" as const } : {}) } });
      return;
    case "text":
      slide.addText(shape.text, {
        ...at(shape.box), objectName: name, fontFace: font(shape.title), fontSize: shape.size * s, color: shape.colour, bold: shape.bold, italic: shape.italic, margin: 0,
        align: shape.align ?? "left", valign: shape.valign ?? "top", charSpacing: shape.spacing, ...(shape.fill ? { fill: { color: shape.fill } } : {}), ...(shape.oneLine ? { fit: "shrink" as const } : {}),
      });
      return;
    case "table":
      slide.addTable(
        shape.rows.map((row) =>
          row.map((c) => ({
            text: c.text,
            options: { color: c.colour, bold: c.bold, italic: c.italic, align: c.align ?? ("left" as const), fontSize: (c.size ?? shape.size) * s, ...(c.fill ? { fill: { color: c.fill } } : {}) },
          })),
        ),
        {
          objectName: name, x: shape.box.x * s, y: shape.box.y * s, w: shape.box.w * s, colW: shape.widths.map((w) => w * s), fontFace: font(), fontSize: shape.size * s, valign: "middle", autoPage: false,
          margin: [shape.padding.y * s, shape.padding.x * s, shape.padding.y * s, shape.padding.x * s], border: { type: "solid", color: shape.line, pt: 0.75 },
          ...(shape.rowHeight ? { rowH: shape.rowHeight * s } : {}),
        },
      );
      return;
    case "chart":
      if (forCanva) return chartShapes(shape).forEach((part) => paint(slide, part, look, s, forCanva));
      slide.addChart("bar", shape.series.map((x) => ({ name: x.name, labels: shape.periods, values: x.bars.map((b) => b.value) })), {
        ...at(shape.box), objectName: name, barDir: "col", barGrouping: "clustered", chartColors: shape.series.map((x) => x.colour),
        showLegend: true, legendPos: "b", dataLabelFontFace: font(), legendFontFace: font(), legendColor: shape.colours.ink, catAxisLabelFontFace: font(), catAxisLabelColor: shape.colours.ink,
        valAxisLabelFontFace: font(), valAxisLabelColor: shape.colours.ink, valAxisLabelFormatCode: "£#,##0,K",
        showTitle: true, title: "GBP, approved figures only", titleFontFace: font(), titleFontSize: 11, titleColor: shape.colours.muted,
      });
  }
}

/** `forCanva` makes the version Canva can import: the chart as shapes, and the sources on visible slides at the end. */
export async function buildPptx(slides: SlideContent[], info: DeckInfo, { forCanva = false, style = { look: defaultLook() } }: { forCanva?: boolean; style?: DeckStyle } = {}): Promise<Buffer> {
  const { look } = style;
  const template = look.layout && style.template; // without a usable layout only the colours and fonts are taken
  const scale = template?.scale ?? 1;
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "A2IK", width: SLIDE_W * scale, height: SLIDE_H * scale }); // 13.33 x 7.5 inches (16:9) unless the template differs
  pptx.layout = "A2IK";
  pptx.theme = { headFontFace: look.fonts.heading, bodyFontFace: look.fonts.body };
  pptx.title = `${info.codeName}: executive deck (synthetic)`;
  pptx.company = "A2IK proof of concept";
  if (info.ref) pptx.subject = info.ref;
  const sources = forCanva ? sourcesSlides(slides.map((s) => ({ number: s.number, text: slideSources(s) }))) : [];
  const placed: PlacedSlide[] = [];
  const add = (slideLook: Look, shapes: Shape[], words: string) => {
    const slide = pptx.addSlide();
    if (!template) {
      slide.background = { color: look.colours.page };
      for (const art of look.art) if (art.kind === "rect" && art.fill) paint(slide, { kind: "rect", box: art.box, fill: art.fill }, look, scale, forCanva);
    }
    // In a template each shape is numbered, so into-template.ts can find the ones that go in the template's own boxes.
    shapes.forEach((shape, i) => paint(slide, shape, slideLook, scale, forCanva, template && shapeMark(i)));
    slide.addNotes(words);
    placed.push({ look: slideLook, shapes });
  };
  const cover = template ? drawCover(coverWords(info), look) : [];
  if (cover.length) add(look.uses!.cover!, cover, "Cover page added by A2IK. It holds no figures.");
  for (const content of [...slides, ...sources]) add(lookFor(look, content), drawSlide(content, look, { codeName: info.codeName, footer: footer(info), short: shortFooter(info) }), slideNotes(content));
  const file = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
  return template ? putIntoTemplate(file, template.file, placed, scale) : file;
}
