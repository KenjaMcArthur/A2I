import type { CSSProperties, ReactNode } from "react";
import { chartShapes, drawCover, drawSlide, lookFor, type Cover, type Shape, type TableShape, type TextShape } from "@/modules/presentation/draw-slide";
import { SLIDE_H, SLIDE_W, type Art, type Box, type Look } from "@/modules/presentation/look";
import type { SlideContent } from "@/modules/presentation/deck-data";

/**
 * One slide on screen, painted from the same shapes as the PowerPoint file (draw-slide.ts), at any width.
 * Every size is a share of the slide's own width ("cqw"), so a small slide is the large one, shrunk.
 */
type Props = {
  /** A slide, or the words on the cover. */
  slide: SlideContent | Cover;
  look: Look;
  codeName: string;
  /** Where the uploaded template's pictures come from; not needed for a standard theme. */
  pictures?: string;
  /** Takes the place of the title, takeaway or commentary, for typing on the slide. */
  edit?: Edit;
  /** Someone clicked a table cell: the Studio then shows where that figure comes from. */
  onCell?: (text: string) => void;
  /** Drawn over the slide, in the same units. */
  children?: ReactNode;
};
type Edit = (shape: TextShape, style: CSSProperties) => ReactNode;

export const inches = (n: number) => `${(n / SLIDE_W) * 100}cqw`;
const points = (n: number) => inches(n / 72);
const colour = (hex: string) => `#${hex}`;
export const place = (b: Box): CSSProperties => ({ position: "absolute", left: inches(b.x), top: inches(b.y), width: inches(b.w), height: inches(b.h) });
/** The theme's font, then the nearest one most computers have. */
export const fontStack = (font: string) => `"${font}", ${/georgia|times|garamond|cambria|serif|palatino|book/i.test(font) ? "Georgia, serif" : "Carlito, Arial, sans-serif"}`;
const VALIGN = { top: "flex-start", middle: "center", bottom: "flex-end" } as const;

export function SlideCanvas({ slide, look: deckLook, codeName, pictures, edit, onCell, children }: Props) {
  const cover = "subtitle" in slide;
  const look = cover ? (deckLook.uses?.cover ?? deckLook) : lookFor(deckLook, slide);
  const drawn = cover ? drawCover(slide, deckLook) : drawSlide(slide, deckLook, { codeName, footer: "Synthetic data · Approved records only · The date, version and reference are added when you export", short: "Synthetic data · Approved records only" });
  const shapes = drawn.flatMap((s) => (s.kind === "chart" ? chartShapes(s) : [s]));
  return (
    <div style={{ containerType: "inline-size", position: "relative", overflow: "hidden", aspectRatio: `${SLIDE_W} / ${SLIDE_H}`, width: "100%", background: colour(look.colours.page), fontFamily: fontStack(look.fonts.body), lineHeight: 1.2 }}>
      {look.art.map((a, i) => <Behind key={`art-${i}`} art={a} pictures={pictures} />)}
      {shapes.map((s, i) => <Painted key={i} shape={s} look={look} edit={edit} onCell={onCell} />)}
      {children}
    </div>
  );
}

function Behind({ art, pictures }: { art: Art; pictures?: string }) {
  if (art.kind === "picture") {
    // A template's own picture, served by A2IK after an access check, so Next.js's image service must not cache it.
    // eslint-disable-next-line @next/next/no-img-element
    return pictures ? <img src={`${pictures}&picture=${art.picture}`} alt="" loading="lazy" style={place(art.box)} /> : null;
  }
  if (art.kind === "text") {
    return <Words shape={{ kind: "text", box: { ...art.box, x: art.box.x + 0.1, w: art.box.w - 0.2 }, text: art.text, size: art.size, colour: art.colour, bold: art.bold, align: art.align, valign: "middle" }} />;
  }
  return <div style={{ ...place(art.box), background: art.fill ? colour(art.fill) : undefined, border: art.line ? `${points(1)} solid ${colour(art.line)}` : undefined, borderRadius: art.kind === "ellipse" ? "50%" : undefined }} />;
}

function Painted({ shape, look, edit, onCell }: { shape: Shape; look: Look } & Pick<Props, "edit" | "onCell">) {
  switch (shape.kind) {
    case "text":
      return <Words shape={shape} font={shape.title ? look.fonts.heading : undefined} edit={edit} />;
    case "table":
      return <Table shape={shape} onCell={onCell} />;
    case "rect":
      return <div style={{ ...place(shape.box), background: colour(shape.fill), border: shape.line ? `${points(0.75)} solid ${colour(shape.line)}` : undefined, borderRadius: shape.round ? inches(0.12) : undefined }} />;
    case "line": {
      const border = `max(1px, ${points(shape.width)}) ${shape.dashed ? "dashed" : "solid"} ${colour(shape.colour)}`;
      return <div style={{ ...place(shape.box), ...(shape.box.w === 0 ? { borderLeft: border } : { borderTop: border }) }} />;
    }
    case "chart":
      return null; // already turned into plain shapes above
  }
}

function Words({ shape, font, edit }: { shape: TextShape; font?: string; edit?: Edit }) {
  const style: CSSProperties = {
    ...place(shape.box), display: "flex", flexDirection: "column", justifyContent: VALIGN[shape.valign ?? "top"], color: colour(shape.colour), fontSize: points(shape.size),
    fontWeight: shape.bold ? 700 : 400, fontStyle: shape.italic ? "italic" : "normal", textAlign: shape.align ?? "left", background: shape.fill ? colour(shape.fill) : undefined,
    letterSpacing: shape.spacing ? points(shape.spacing) : undefined, ...(font ? { fontFamily: fontStack(font) } : {}),
  };
  if (edit && (shape.title || shape.words)) return edit(shape, style);
  const line: CSSProperties = shape.oneLine ? { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } : { overflowWrap: "anywhere", whiteSpace: "pre-line" };
  return (
    <div style={style}>
      {shape.title ? <h2 style={line}>{shape.text}</h2> : <span style={line}>{shape.text}</span>}
    </div>
  );
}

function Table({ shape, onCell }: { shape: TableShape; onCell?: Props["onCell"] }) {
  const total = shape.widths.reduce((a, b) => a + b, 0);
  return (
    <table style={{ position: "absolute", left: inches(shape.box.x), top: inches(shape.box.y), width: inches(shape.box.w), tableLayout: "fixed", borderCollapse: "collapse" }}>
      <colgroup>
        {shape.widths.map((w, i) => <col key={i} style={{ width: `${(w / total) * 100}%` }} />)}
      </colgroup>
      <tbody>
        {shape.rows.map((row, r) => (
          <tr key={r} style={{ height: shape.rowHeight ? inches(shape.rowHeight) : undefined }}>
            {row.map((c, i) => (
              <td
                key={i}
                onClick={onCell && (() => onCell(c.text))}
                style={{
                  cursor: onCell ? "help" : undefined,
                  padding: `${inches(shape.padding.y)} ${inches(shape.padding.x)}`, border: `max(0.5px, ${points(0.75)}) solid ${colour(shape.line)}`, fontSize: points(c.size ?? shape.size), color: colour(c.colour),
                  background: c.fill ? colour(c.fill) : undefined, fontWeight: c.bold ? 700 : 400, fontStyle: c.italic ? "italic" : "normal", textAlign: c.align ?? "left", verticalAlign: "middle", overflowWrap: "anywhere",
                }}
              >
                {c.text}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
