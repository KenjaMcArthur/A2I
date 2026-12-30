import { mix, readable, withLightness } from "./colour-maths";
import { lookColours, SLIDE_H, SLIDE_W, type Art, type Box, type Frame } from "./look";
import { attr, child, children, PptxPackage } from "./pptx-package";
import { StudioError } from "./studio-error";
import type { TemplateLayout, TemplateReading } from "./template-look";

/**
 * Reads an uploaded PowerPoint template with ordinary code (decision D-37): its colours, fonts, layouts, logo and
 * background. The words on any slides in it are never read. The result is saved with the template, so the file is
 * read once. If the layouts can't be used safely, `whyNotFull` says why, and only the colours and fonts are used.
 */
const EMU = 914400; // PowerPoint's units in one inch
const PICTURE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif" };
/** What a template may point at. Anything else (embedded files, controls, media) means "colours and fonts only". */
const SAFE = new Set(["slideMaster", "slideLayout", "theme", "image", "hyperlink", "tags"]);
const num = (e: Element | null, name: string) => Number(attr(e, name) ?? NaN);

export async function readTemplate(data: Uint8Array): Promise<TemplateReading> {
  const pkg = await PptxPackage.open(data);
  if (!pkg.has("ppt/presentation.xml") || !pkg.has("[Content_Types].xml")) throw new StudioError("This isn't a PowerPoint file A2IK can read. Save it as .pptx or .potx, without a password, and try again.");
  if (pkg.names().some((n) => /vbaProject/i.test(n)) || (await pkg.bytes("[Content_Types].xml")).includes("macroEnabled")) {
    throw new StudioError("This file holds macros (small programs). Save it in PowerPoint as .pptx or .potx and try again.");
  }

  const presentation = (await pkg.xml("ppt/presentation.xml")).documentElement;
  const size = child(presentation, "sldSz");
  const width = num(size, "cx") / EMU;
  const height = num(size, "cy") / EMU;
  const masterPart = (await pkg.rels("ppt/presentation.xml")).find((r) => r.type === "slideMaster")?.target;
  if (!masterPart || !pkg.has(masterPart) || !(width > 0) || !(height > 0)) throw new StudioError("A2IK couldn't find a slide design in this file.");

  const master = (await pkg.xml(masterPart)).documentElement;
  const masterRels = await pkg.rels(masterPart);
  const themePart = masterRels.find((r) => r.type === "theme")?.target;
  if (!themePart || !pkg.has(themePart)) throw new StudioError("A2IK couldn't find a theme in this file.");
  const theme = readTheme((await pkg.xml(themePart)).documentElement, child(master, "clrMap"));

  const pictures: TemplateReading["pictures"] = [];
  const pictureNumber = (part: string): number | null => {
    const type = PICTURE_TYPES[part.split(".").at(-1)!.toLowerCase()];
    if (!type || !pkg.has(part)) return null;
    const known = pictures.findIndex((p) => p.part === part);
    return known >= 0 ? known : pictures.push({ part, type }) - 1;
  };
  const scale = width / SLIDE_W;
  const reader = { theme, scale, pictureNumber };

  let whyNotFull: string | null = null;
  if (Math.abs(width / height - SLIDE_W / SLIDE_H) > 0.02) whyNotFull = "its slides aren't widescreen (16:9)";
  else if (!presentation.namespaceURI?.startsWith("http://schemas.openxmlformats.org/")) whyNotFull = "it was saved in PowerPoint's 'Strict' format";
  else whyNotFull = await unsafeContents(pkg);

  const masterArt = drawnBehind(master, masterRels, reader);
  const masterBackground = background(master, masterRels, reader);
  const layouts: (TemplateLayout & { type: string })[] = [];
  let page = theme.colour("bg1");
  for (const rel of masterRels.filter((r) => r.type === "slideLayout" && pkg.has(r.target))) {
    const layout = (await pkg.xml(rel.target)).documentElement;
    const rels = await pkg.rels(rel.target);
    const frame = findFrame(layout, master, theme, scale, theme.colour("bg1"));
    if (!frame) continue;
    const own = drawnBehind(layout, rels, reader);
    const behind = background(layout, rels, reader) ?? masterBackground;
    const inherited = attr(layout, "showMasterSp") === "0" ? { art: [], notShown: 0, boxes: [] } : masterArt;
    if (layouts.length === 0 && behind?.colour) page = behind.colour;
    layouts.push({
      part: rel.target,
      name: attr(child(layout, "cSld"), "name") || "Unnamed layout",
      type: attr(layout, "type") ?? "",
      frame: { ...frame, ...panelBehind(frame, [...inherited.boxes, ...own.boxes], behind?.picture != null || Boolean(behind?.approximate)) },
      art: [
        { kind: "rect", box: { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H }, fill: behind?.colour ?? theme.colour("bg1"), line: null },
        ...(behind?.picture != null ? [{ kind: "picture" as const, box: { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H }, picture: behind.picture }] : []),
        ...inherited.art,
        ...own.art,
      ],
      notShown: inherited.notShown + own.notShown + (behind?.approximate ? 1 : 0),
    });
  }
  if (!whyNotFull && layouts.length === 0) whyNotFull = "none of its layouts has a title with room for a table below it";

  const colours = lookColours({ page: whyNotFull ? "FFFFFF" : page, ink: whyNotFull ? theme.colour("dk1") : theme.colour("tx1"), accent: theme.colour("accent1"), accent2: theme.colour("accent2") });
  const band = theme.colour("dk2");
  const order = (l: { type: string }) => (l.type === "titleOnly" ? 0 : l.type === "obj" ? 1 : 2);
  return {
    version: 1,
    fonts: theme.fonts,
    colours,
    band: { fill: band, ink: readable(band, ["FFFFFF", "1A1A1A"]) },
    scale,
    pictures,
    layouts: whyNotFull ? [] : [...layouts].sort((a, b) => order(a) - order(b)).map((l) => ({ part: l.part, name: l.name, frame: l.frame, art: l.art, notShown: l.notShown })),
    whyNotFull,
  };
}

/** Follow every link from the design, and say why it can't be used whole if one leads to something A2IK doesn't trust. */
async function unsafeContents(pkg: PptxPackage): Promise<string | null> {
  const queue = (await pkg.rels("ppt/presentation.xml")).filter((r) => r.type === "slideMaster").map((r) => r.target);
  const seen = new Set<string>();
  while (queue.length) {
    const part = queue.pop()!;
    if (seen.has(part)) continue;
    seen.add(part);
    if (!pkg.has(part)) return "part of its design is missing";
    for (const r of await pkg.rels(part)) {
      if (!SAFE.has(r.type)) return "its design holds embedded objects or media";
      if (!r.external) queue.push(r.target);
      else if (r.type !== "hyperlink" || !/^(https?:|mailto:)/i.test(r.target)) return "its design loads files from elsewhere";
    }
  }
  return null;
}

type Theme = { colour: (name: string) => string; pick: (node: Element | null) => string | null; fonts: { heading: string; body: string }; font: (name: string | null) => string | null };

function readTheme(theme: Element, map: Element | null): Theme {
  const elements = child(theme, "themeElements");
  const scheme = child(elements, "clrScheme");
  const stated = new Map<string, string>();
  for (const c of children(scheme)) {
    const value = children(c)[0];
    const hex = attr(value, "lastClr") ?? attr(value, "val") ?? "";
    if (/^[0-9a-f]{6}$/i.test(hex)) stated.set(c.localName!, hex.toUpperCase());
  }
  const defaults: Record<string, string> = { dk1: "000000", lt1: "FFFFFF", dk2: "44546A", lt2: "E7E6E6", accent1: "4472C4", accent2: "ED7D31" };
  /** "bg1" and "tx1" go through the master's colour map, which is how a template turns itself dark. */
  const colour = (name: string): string => {
    const mapped = attr(map, name) || ({ bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" } as Record<string, string>)[name] || name;
    return stated.get(mapped) ?? defaults[mapped] ?? defaults.accent1;
  };
  /** The colour inside a fill, with its "lighter" and "darker" settings applied. */
  const pick = (node: Element | null): string | null => {
    const c = children(node).find((e) => ["srgbClr", "schemeClr", "sysClr", "prstClr"].includes(e.localName!));
    if (!c) return null;
    const val = attr(c, "val") ?? "";
    if (c.localName === "schemeClr" && val === "phClr") return null;
    let hex = c.localName === "schemeClr" ? colour(val) : c.localName === "sysClr" ? (attr(c, "lastClr") ?? "000000") : c.localName === "prstClr" ? ({ white: "FFFFFF", black: "000000" }[val] ?? "808080") : val;
    if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
    const share = (name: string) => (child(c, name) ? num(child(c, name), "val") / 100000 : null);
    const [mod, off, shade, tint] = ["lumMod", "lumOff", "shade", "tint"].map(share);
    if (mod !== null || off !== null) hex = withLightness(hex, mod ?? 1, off ?? 0);
    if (shade !== null) hex = mix("000000", hex, shade);
    if (tint !== null) hex = mix("FFFFFF", hex, tint);
    return hex.toUpperCase();
  };
  const fontOf = (which: string) => cleanFont(attr(child(elements, "fontScheme", which, "latin"), "typeface")) ?? "Calibri";
  const fonts = { heading: fontOf("majorFont"), body: fontOf("minorFont") };
  const font = (name: string | null) => (name?.startsWith("+mj") ? fonts.heading : name?.startsWith("+mn") ? fonts.body : cleanFont(name));
  return { colour, pick, fonts, font };
}

/** A font name goes into the page's styling, so only plain names are taken. */
const cleanFont = (name: string | null | undefined) => (name && /^[\p{L}\p{N} ._-]{1,60}$/u.test(name) ? name : null);

function boxOf(xfrm: Element | null, scale: number): Box | null {
  const off = child(xfrm, "off");
  const ext = child(xfrm, "ext");
  const [x, y, w, h] = [num(off, "x"), num(off, "y"), num(ext, "cx"), num(ext, "cy")].map((v) => v / EMU / scale);
  return [x, y, w, h].every(Number.isFinite) && (w > 0 || h > 0) ? { x, y, w, h } : null;
}

type Reader = { theme: Theme; scale: number; pictureNumber: (part: string) => number | null };
type Rels = Awaited<ReturnType<PptxPackage["rels"]>>;
const pictureOf = (fill: Element | null, rels: Rels, r: Reader) => {
  const id = attr(child(fill, "blip"), "r:embed");
  const rel = rels.find((x) => x.id === id && !x.external);
  return rel ? r.pictureNumber(rel.target) : null;
};

function background(part: Element, rels: Rels, r: Reader): { colour: string | null; picture: number | null; approximate: boolean } | null {
  const bg = child(part, "cSld", "bg");
  if (!bg) return null;
  const ref = child(bg, "bgRef");
  if (ref) return { colour: r.theme.pick(ref), picture: null, approximate: num(ref, "idx") !== 1001 };
  const pr = child(bg, "bgPr");
  const blip = child(pr, "blipFill");
  if (blip) {
    const picture = pictureOf(blip, rels, r);
    return { colour: null, picture, approximate: picture === null };
  }
  const gradient = child(pr, "gradFill", "gsLst", "gs");
  return { colour: r.theme.pick(gradient ?? child(pr, "solidFill")), picture: null, approximate: gradient !== null };
}

/** The logo, lines and blocks of a design that the screen can draw. Anything else is counted, not guessed. */
function drawnBehind(part: Element, rels: Rels, r: Reader): { art: Art[]; notShown: number; boxes: Box[] } {
  const art: Art[] = [];
  const boxes: Box[] = []; // where everything sits, drawn or not
  let notShown = 0;
  for (const node of children(child(part, "cSld", "spTree"))) {
    if (["nvGrpSpPr", "grpSpPr", "extLst"].includes(node.localName!)) continue;
    if (child(node, "nvSpPr", "nvPr", "ph") || child(node, "nvPicPr", "nvPr", "ph")) continue; // a box for words, not decoration
    const shape = child(node, "spPr");
    const box = boxOf(child(shape, "xfrm") ?? child(node, "grpSpPr", "xfrm"), r.scale);
    if (box) boxes.push(box);
    const turned = Boolean(num(child(shape, "xfrm"), "rot"));
    if (node.localName === "pic") {
      const picture = pictureOf(child(node, "blipFill"), rels, r);
      const cropped = children(child(node, "blipFill", "srcRect")).length > 0 || Boolean(child(node, "blipFill", "srcRect")?.attributes.length);
      if (box && picture !== null && !turned && !cropped) art.push({ kind: "picture", box, picture });
      else notShown++;
      continue;
    }
    const outline = attr(child(shape, "prstGeom"), "prst");
    const plain = outline === "rect" || outline === "roundRect" || outline === "ellipse" || outline === "line";
    if (!box || turned || !plain || !["sp", "cxnSp"].includes(node.localName!)) {
      notShown++;
      continue;
    }
    const none = child(shape, "noFill") !== null || node.localName === "cxnSp" || attr(child(node, "nvSpPr", "cNvSpPr"), "txBox") === "1";
    const gradient = child(shape, "gradFill", "gsLst", "gs");
    if (gradient) notShown++; // drawn in its first colour only
    const stated = r.theme.pick(gradient ?? child(shape, "solidFill"));
    const fill = stated ?? (none ? null : r.theme.pick(child(node, "style", "fillRef")));
    const line = child(shape, "ln", "noFill") ? null : (r.theme.pick(child(shape, "ln", "solidFill")) ?? (node.localName === "cxnSp" ? r.theme.pick(child(node, "style", "lnRef")) : null));
    if (fill || line) art.push({ kind: outline === "ellipse" ? "ellipse" : "rect", box, fill, line });
    const words = wordsIn(node);
    if (words) {
      const run = child(node, "txBody", "p", "r", "rPr");
      const align = attr(child(node, "txBody", "p", "pPr"), "algn");
      art.push({
        kind: "text", box, text: words, size: (num(run, "sz") / 100 || 18) / r.scale, colour: r.theme.pick(child(run, "solidFill")) ?? r.theme.pick(child(node, "style", "fontRef")) ?? r.theme.colour("tx1"),
        bold: attr(run, "b") === "1", align: align === "ctr" ? "center" : align === "r" ? "right" : "left",
      });
    }
  }
  return { art, notShown, boxes };
}

/** A plain block behind A2IK's words if the design has a picture or shape there. */
function panelBehind(frame: Frame, boxes: Box[], picture: boolean): { panel?: Box } {
  const c = frame.content;
  const panel = { x: c.x - 0.12, y: c.y - 0.06, w: c.w + 0.24, h: frame.footer.y + frame.footer.h - c.y + 0.1 };
  const overlaps = (b: Box) => b.x < panel.x + panel.w && b.x + b.w > panel.x && b.y < panel.y + panel.h && b.y + b.h > panel.y;
  return picture || boxes.some(overlaps) ? { panel } : {};
}

const wordsIn = (node: Element) =>
  children(child(node, "txBody"), "p")
    .map((p) => children(p, "r").map((r) => child(r, "t")?.textContent ?? "").join(""))
    .join(" ")
    .trim()
    .slice(0, 200);

type Placeholder = { node: Element; type: string };
const placeholders = (part: Element): Placeholder[] =>
  children(child(part, "cSld", "spTree"), "sp").flatMap((node) => {
    const ph = child(node, "nvSpPr", "nvPr", "ph");
    return ph ? [{ node, type: attr(ph, "type") || "obj" }] : [];
  });

/**
 * Where the title, the content and the small print go on a layout. A box a layout doesn't state is the master's.
 * Null when the layout can't hold an A2IK slide: no title, a title in the middle, or too little room below it.
 */
function findFrame(layout: Element, master: Element, theme: Theme, scale: number, page: string): Frame | null {
  const own = placeholders(layout);
  const parent = placeholders(master);
  const title = own.find((p) => p.type === "title");
  if (!title) return null;
  const masterTitle = parent.find((p) => p.type === "title")?.node ?? null;
  const place = (node: Element | null | undefined) => {
    const box = boxOf(child(node, "spPr", "xfrm"), scale);
    return box && box.w > 0 && box.h > 0 ? box : null;
  };
  const t = place(title.node) ?? place(masterTitle);
  if (!t || t.w < SLIDE_W * 0.4 || t.y + t.h > SLIDE_H * 0.4) return null;

  const body = place(parent.find((p) => p.type === "body" || p.type === "obj")?.node);
  const x = Math.max(0.2, body?.x ?? t.x);
  const right = Math.min(SLIDE_W - 0.2, body ? body.x + body.w : t.x + t.w);
  const top = t.y + t.h + 0.12;
  // The small print sits in one line at the foot, above anything the template keeps there (date, footer, page number).
  const foot = [...own, ...parent].filter((p) => ["dt", "ftr", "sldNum"].includes(p.type)).map((p) => place(p.node)?.y).filter((y): y is number => y !== undefined && y > SLIDE_H * 0.8);
  const footerY = Math.min(SLIDE_H - 0.35, ...foot) - 0.3;
  const footnoteY = footerY - 0.32;
  const content = { x, y: top, w: right - x, h: footnoteY - 0.05 - top };
  if (content.w < SLIDE_W * 0.6 || content.h < 3.4) return null;

  const levels = [
    child(title.node, "txBody", "lstStyle", "lvl1pPr"),
    child(masterTitle, "txBody", "lstStyle", "lvl1pPr"),
    child(master, "txStyles", "titleStyle", "lvl1pPr"),
  ];
  const first = <T>(read: (level: Element) => T | null) => levels.reduce<T | null>((found, l) => found ?? (l ? read(l) : null), null);
  const align = first((l) => attr(l, "algn"));
  const anchor = attr(child(title.node, "txBody", "bodyPr"), "anchor") ?? attr(child(masterTitle, "txBody", "bodyPr"), "anchor");
  const colour = first((l) => theme.pick(child(l, "defRPr", "solidFill"))) ?? theme.colour("tx1");
  return {
    title: {
      x: t.x + 0.1, y: t.y + 0.05, w: t.w - 0.2, h: t.h - 0.1, // PowerPoint leaves a small margin inside every text box
      size: Math.round((first((l) => Number(attr(child(l, "defRPr"), "sz")) || null) ?? 4400) / 100 / scale * 10) / 10,
      colour,
      bold: first((l) => attr(child(l, "defRPr"), "b") ?? null) === "1",
      align: align === "ctr" ? "center" : align === "r" ? "right" : "left",
      valign: anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top",
    },
    marker: { x, y: footerY, w: 2.9, h: 0.25, colour: readable(page, [theme.colour("accent1"), theme.colour("tx1")]) },
    footer: { x: x + 3, y: footerY, w: content.w - 3 - 2.1, h: 0.25 },
    badge: { x: right - 2, y: footerY, w: 2, h: 0.25 },
    footnote: { x, y: footnoteY, w: content.w, h: 0.28 },
    content,
  };
}
