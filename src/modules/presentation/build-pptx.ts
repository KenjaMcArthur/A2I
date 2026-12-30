import PptxGenJS from "pptxgenjs";
import { sourcesSlides } from "./canva-slides";
import { DECK_VERSION, type SlideContent, type SlideValue } from "./deck-data";
import { chartShapes, drawSlide, type Shape } from "./draw-slide";
import { putIntoTemplate } from "./into-template";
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

const TEMPLATE_MASTER = "A2IK";

/** Paints one shape. `s` is the slide size compared with A2IK's own 13.333 by 7.5 inches. */
function paint(slide: PptxGenJS.Slide, shape: Shape, look: Look, s: number, forCanva: boolean) {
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
    case "text": {
      if (shape.title && look.layoutPart) {
        // The template's own title box: its position, font and colour come from the template.
        const smaller = shape.size < look.frame.title.size;
        slide.addText(shape.text, { placeholder: "title", ...(smaller ? { fontSize: shape.size * s } : {}) } as PptxGenJS.TextPropsOptions);
        return;
      }
      slide.addText(shape.text, {
        ...at(shape.box), fontFace: font(shape.title), fontSize: shape.size * s, color: shape.colour, bold: shape.bold, italic: shape.italic, margin: 0,
        align: shape.align ?? "left", valign: shape.valign ?? "top", charSpacing: shape.spacing, ...(shape.fill ? { fill: { color: shape.fill } } : {}), ...(shape.oneLine ? { fit: "shrink" as const } : {}),
      });
      return;
    }
    case "table":
      slide.addTable(
        shape.rows.map((row) =>
          row.map((c) => ({
            text: c.text,
            options: { color: c.colour, bold: c.bold, italic: c.italic, align: c.align ?? ("left" as const), fontSize: (c.size ?? shape.size) * s, ...(c.fill ? { fill: { color: c.fill } } : {}) },
          })),
        ),
        {
          x: shape.box.x * s, y: shape.box.y * s, w: shape.box.w * s, colW: shape.widths.map((w) => w * s), fontFace: font(), fontSize: shape.size * s, valign: "middle", autoPage: false,
          margin: [shape.padding.y * s, shape.padding.x * s, shape.padding.y * s, shape.padding.x * s], border: { type: "solid", color: shape.line, pt: 0.75 },
          ...(shape.rowHeight ? { rowH: shape.rowHeight * s } : {}),
        },
      );
      return;
    case "chart":
      if (forCanva) return chartShapes(shape).forEach((part) => paint(slide, part, look, s, forCanva));
      slide.addChart("bar", shape.series.map((x) => ({ name: x.name, labels: shape.periods, values: x.bars.map((b) => b.value) })), {
        ...at(shape.box), barDir: "col", barGrouping: "clustered", chartColors: shape.series.map((x) => x.colour),
        showLegend: true, legendPos: "b", dataLabelFontFace: font(), legendFontFace: font(), legendColor: shape.colours.ink, catAxisLabelFontFace: font(), catAxisLabelColor: shape.colours.ink,
        valAxisLabelFontFace: font(), valAxisLabelColor: shape.colours.ink, valAxisLabelFormatCode: "£#,##0,K",
        showTitle: true, title: "GBP, approved figures only", titleFontFace: font(), titleFontSize: 11, titleColor: shape.colours.muted,
      });
  }
}

/** `forCanva` makes the version Canva can import: the chart as shapes, and the sources on visible slides at the end. */
export async function buildPptx(slides: SlideContent[], info: DeckInfo, { forCanva = false, style = { look: defaultLook() } }: { forCanva?: boolean; style?: DeckStyle } = {}): Promise<Buffer> {
  const { look, template } = style;
  const scale = template?.scale ?? 1;
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "A2IK", width: SLIDE_W * scale, height: SLIDE_H * scale }); // 13.33 x 7.5 inches (16:9) unless the template differs
  pptx.layout = "A2IK";
  pptx.theme = { headFontFace: look.fonts.heading, bodyFontFace: look.fonts.body };
  pptx.title = `${info.codeName}: executive deck (synthetic)`;
  pptx.company = "A2IK proof of concept";
  if (info.ref) pptx.subject = info.ref;
  if (template) {
    const t = look.frame.title;
    pptx.defineSlideMaster({ title: TEMPLATE_MASTER, objects: [{ placeholder: { options: { name: "title", type: "title", x: t.x * scale, y: t.y * scale, w: t.w * scale, h: t.h * scale }, text: "" } }] });
  }

  const sources = forCanva ? sourcesSlides(slides.map((s) => ({ number: s.number, text: slideSources(s) }))) : [];
  for (const content of [...slides, ...sources]) {
    const slide = pptx.addSlide(template ? { masterName: TEMPLATE_MASTER } : undefined);
    if (!template) {
      slide.background = { color: look.colours.page };
      for (const art of look.art) if (art.kind === "rect" && art.fill) paint(slide, { kind: "rect", box: art.box, fill: art.fill }, look, scale, forCanva);
    }
    for (const shape of drawSlide(content, look, { codeName: info.codeName, footer: footer(info) })) paint(slide, shape, look, scale, forCanva);
    slide.addNotes(slideNotes(content));
  }
  const file = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
  return template && look.layoutPart ? putIntoTemplate(file, template.file, look.layoutPart) : file;
}
