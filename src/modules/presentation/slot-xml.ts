import type { ChartShape, Shape, TableShape, TextShape } from "./draw-slide";
import type { Look, Slot, SlotRef } from "./look";

/**
 * Writes what goes in a template's own boxes ("placeholders") as PowerPoint XML (decision D-38). PptxGenJS can't put a
 * table in a placeholder or use a template's table style, so its version of these shapes is replaced by this one.
 * Words carry no position, font or colour of their own: PowerPoint takes those from the template.
 */
const EMU = 914400; // PowerPoint's units in one inch
const emu = (n: number) => Math.round(n * EMU);
export const escapeXml = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const NAMES: Record<Slot, string> = { title: "Title", subtitle: "Subtitle", content: "Content Placeholder", left: "Content Placeholder left", right: "Content Placeholder right", footer: "Footer Placeholder", number: "Slide Number Placeholder" };
export type Filled = TextShape | TableShape | ChartShape;
/** The shapes A2IK writes itself on a slide inside a template: every table, and whatever goes in one of its boxes. */
export const isFilled = (shape: Shape, look: Look): shape is Filled =>
  Boolean(look.layout) && (shape.kind === "table" || ((shape.kind === "text" || shape.kind === "chart") && Boolean(shape.slot && look.layout!.slots[shape.slot])));

/** Turns a fixed colour into the template's, when it is one of the template's. */
export function colourXml(hex: string, look: Look): string {
  const link = look.layout?.links[hex];
  if (!link) return `<a:srgbClr val="${hex}"/>`;
  const step = `${link.mod !== undefined && link.mod !== 1 ? `<a:lumMod val="${Math.round(link.mod * 100000)}"/>` : ""}${link.off ? `<a:lumOff val="${Math.round(link.off * 100000)}"/>` : ""}`;
  return step ? `<a:schemeClr val="${link.name}">${step}</a:schemeClr>` : `<a:schemeClr val="${link.name}"/>`;
}

/** The same for a whole slide or chart that PptxGenJS wrote. Its fixed font names become "the template's text font". */
export const followTheme = (xml: string, look: Look) =>
  xml
    .replace(/<a:srgbClr val="([0-9A-Fa-f]{6})"\s*\/>/g, (_, hex: string) => colourXml(hex.toUpperCase(), look))
    .replace(/<a:latin typeface="[^"]*"[^>]*\/>/g, '<a:latin typeface="+mn-lt"/>')
    .replace(/<a:(ea|cs) typeface="[^"]*"[^>]*\/>/g, "");

const placeholder = (ref: SlotRef | undefined) => (ref ? `<p:nvPr><p:ph${ref.type ? ` type="${escapeXml(ref.type)}"` : ""}${ref.idx ? ` idx="${escapeXml(ref.idx)}"` : ""}/></p:nvPr>` : "<p:nvPr/>");

const run = (text: string, options: string, inside = "") => `<a:r><a:rPr lang="en-GB"${options}>${inside}</a:rPr><a:t>${escapeXml(text)}</a:t></a:r>`;

/** `scale` is the template's slide size against A2IK's. `chartFrame` is the link to the chart PptxGenJS wrote. */
export function filledXml(shape: Filled, id: number, look: Look, scale: number, chartFrame: string | null): string {
  const ref = shape.slot && look.layout!.slots[shape.slot];
  const name = ref ? `${NAMES[shape.slot!]} ${id}` : `Table ${id}`;
  const properties = `<p:cNvPr id="${id}" name="${name}"/>`;
  const at = `<p:xfrm><a:off x="${emu(shape.box.x * scale)}" y="${emu(shape.box.y * scale)}"/><a:ext cx="${emu(shape.box.w * scale)}" cy="${emu(shape.box.h * scale)}"/></p:xfrm>`;
  const frame = (graphic: string) => `<p:graphicFrame><p:nvGraphicFramePr>${properties}<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr>${placeholder(ref)}</p:nvGraphicFramePr>${at}${graphic}</p:graphicFrame>`;
  if (shape.kind === "chart") return frame(chartFrame!);
  if (shape.kind === "table") return frame(tableXml(shape, look, scale));
  const usual = { title: look.frame.title.size, subtitle: look.frame.subtitle?.size, footer: look.frame.ownFooter?.size, number: look.frame.ownNumber?.size }[shape.slot as "title"];
  const smaller = usual !== undefined && shape.size < usual ? ` sz="${Math.round(shape.size * scale * 100)}"` : "";
  const lines = shape.text.split("\n").map((l) => `<a:p>${l ? run(l, smaller) : ""}</a:p>`).join("");
  return `<p:sp><p:nvSpPr>${properties}<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>${placeholder(ref)}</p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${lines}</p:txBody></p:sp>`;
}

/** A table in the template's own table style. A cell states a colour only where it differs, such as red for a critical risk. */
function tableXml(t: TableShape, look: Look, scale: number): string {
  const style = look.table;
  const margin = `marL="${emu(t.padding.x * scale)}" marR="${emu(t.padding.x * scale)}" marT="${emu(t.padding.y * scale)}" marB="${emu(t.padding.y * scale)}" anchor="ctr"`;
  const height = emu((t.rowHeight || (t.size * 1.3) / 72 + 2 * t.padding.y) * scale);
  const rows = t.rows.map((row, r) => {
    const top = t.heading && r === 0;
    const given = (top ? style.stated?.heading : style.stated?.rows) ? null : top ? style.heading.ink : style.colours.ink; // what the style already does
    const cells = row.map((c) => {
      const options = ` sz="${Math.round((c.size ?? t.size) * scale * 100)}"${c.bold ? ' b="1"' : ""}${c.italic ? ' i="1"' : ""}`;
      const colour = c.colour === given ? "" : `<a:solidFill>${colourXml(c.colour, look)}</a:solidFill>`;
      const align = c.align && c.align !== "left" ? `<a:pPr algn="${c.align === "right" ? "r" : "ctr"}"/>` : "";
      const words = c.text.split("\n").map((l) => `<a:p>${align}${l ? run(l, options, colour) : `<a:endParaRPr lang="en-GB"${options}/>`}</a:p>`).join("");
      return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${words}</a:txBody><a:tcPr ${margin}/></a:tc>`;
    });
    return `<a:tr h="${height}">${cells.join("")}</a:tr>`;
  });
  const grid = t.widths.map((w) => `<a:gridCol w="${emu(w * scale)}"/>`).join("");
  return `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${t.heading ? ' firstRow="1"' : ""} bandRow="1"><a:tableStyleId>${escapeXml(style.id!)}</a:tableStyleId></a:tblPr><a:tblGrid>${grid}</a:tblGrid>${rows.join("")}</a:tbl></a:graphicData></a:graphic>`;
}
