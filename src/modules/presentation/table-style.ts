/**
 * PowerPoint's usual table style ("Medium Style 2, Accent 1"): a heading in the template's first accent colour and rows in
 * two lighter shades of it. Used when a template doesn't describe a table style of its own. The description goes into
 * the exported file, because a program other than PowerPoint may not know the style by its number.
 */
export const MEDIUM_STYLE_2 = "{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}";

const line = (side: string, width = 12700) => `<a:${side}><a:ln w="${width}" cmpd="sng"><a:solidFill><a:schemeClr val="lt1"/></a:solidFill></a:ln></a:${side}>`;
const accent = (tint?: number) => `<a:fill><a:solidFill><a:schemeClr val="accent1">${tint ? `<a:tint val="${tint}"/>` : ""}</a:schemeClr></a:solidFill></a:fill>`;
const words = (colour: string, bold = "") => `<a:tcTxStyle${bold}><a:fontRef idx="minor"><a:prstClr val="black"/></a:fontRef><a:schemeClr val="${colour}"/></a:tcTxStyle>`;
const strong = (part: string, border = "") => `<a:${part}>${words("lt1", ' b="on"')}<a:tcStyle><a:tcBdr>${border}</a:tcBdr>${accent()}</a:tcStyle></a:${part}>`;
const band = (part: string) => `<a:${part}><a:tcStyle><a:tcBdr/>${accent(40000)}</a:tcStyle></a:${part}>`;

const DESCRIPTION =
  `<a:tblStyle xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" styleId="${MEDIUM_STYLE_2}" styleName="Medium Style 2 - Accent 1">` +
  `<a:wholeTbl>${words("dk1")}<a:tcStyle><a:tcBdr>${["left", "right", "top", "bottom", "insideH", "insideV"].map((s) => line(s)).join("")}</a:tcBdr>${accent(20000)}</a:tcStyle></a:wholeTbl>` +
  `${band("band1H")}<a:band2H><a:tcStyle><a:tcBdr/></a:tcStyle></a:band2H>${band("band1V")}<a:band2V><a:tcStyle><a:tcBdr/></a:tcStyle></a:band2V>` +
  `${strong("lastCol")}${strong("firstCol")}${strong("lastRow", line("top", 38100))}${strong("firstRow", line("bottom", 38100))}</a:tblStyle>`;

/** The template's list of table styles with this one added. `list` is null when the template has no list. */
export function withMediumStyle2(list: string | null): string {
  if (list?.includes(`styleId="${MEDIUM_STYLE_2}"`)) return list;
  const open = list?.match(/<a:tblStyleLst[^>]*?(?=\/?>)/)?.[0];
  const inside = list?.match(/<a:tblStyleLst[^>]*[^/]>([\s\S]*)<\/a:tblStyleLst>/)?.[1] ?? "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${open ?? `<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="${MEDIUM_STYLE_2}"`}>${DESCRIPTION}${inside}</a:tblStyleLst>`;
}
