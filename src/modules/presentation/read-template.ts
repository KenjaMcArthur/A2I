import { blendLight, contrast, average, colourfulness, distance, mix, readable, visible, withLightness } from "./colour-maths";
import { lookColours, SLIDE_H, SLIDE_W, statusInk, type Art, type Box, type BoxStyle, type Frame, type LookColours, type ThemeColour } from "./look";
import { attr, child, children, PptxPackage } from "./pptx-package";
import { pngTone } from "./png-tones";
import { StudioError } from "./studio-error";
import { MEDIUM_STYLE_2 } from "./table-style";
import { READING_VERSION, type TemplateLayout, type TemplateReading } from "./template-look";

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
  const masterParts = (await pkg.rels("ppt/presentation.xml")).filter((r) => r.type === "slideMaster" && pkg.has(r.target)).map((r) => r.target);
  if (masterParts.length === 0 || !(width > 0) || !(height > 0)) throw new StudioError("A2IK couldn't find a slide design in this file.");

  const pictures: TemplateReading["pictures"] = [];
  const pictureNumber = (part: string): number | null => {
    const type = PICTURE_TYPES[part.split(".").at(-1)!.toLowerCase()];
    if (!type || !pkg.has(part)) return null;
    const known = pictures.findIndex((p) => p.part === part);
    return known >= 0 ? known : pictures.push({ part, type }) - 1;
  };
  const scale = width / SLIDE_W;
  const tableStyles = (await pkg.rels("ppt/presentation.xml")).find((r) => r.type === "tableStyles" && pkg.has(r.target));
  const styles = tableStyles ? (await pkg.xml(tableStyles.target)).documentElement : null;

  let whyNotFull: string | null = null;
  if (Math.abs(width / height - SLIDE_W / SLIDE_H) > 0.02) whyNotFull = "its slides aren't widescreen (16:9)";
  else if (!presentation.namespaceURI?.startsWith("http://schemas.openxmlformats.org/")) whyNotFull = "it was saved in PowerPoint's 'Strict' format";
  else whyNotFull = await unsafeContents(pkg);

  /** How see-through the design's pictures are. Each picture is looked at once. */
  const faint = new Map<string, Tone | null>();
  const lookAt = async (rels: Rels) => {
    for (const r of rels) if (r.type === "image" && /\.png$/i.test(r.target) && !faint.has(r.target) && pkg.has(r.target)) faint.set(r.target, pngTone(await pkg.bytes(r.target)));
  };

  // A file can hold several designs ("masters"), each with its own fonts, colours and layouts. All of them are read.
  let first: Theme | null = null;
  const layouts: TemplateLayout[] = [];
  for (const [m, masterPart] of masterParts.entries()) {
    const master = (await pkg.xml(masterPart)).documentElement;
    const masterRels = await pkg.rels(masterPart);
    const themePart = masterRels.find((r) => r.type === "theme")?.target;
    if (!themePart || !pkg.has(themePart)) {
      if (m > 0) continue;
      throw new StudioError("A2IK couldn't find a theme in this file.");
    }
    const themeXml = (await pkg.xml(themePart)).documentElement;
    const masterMap = child(master, "clrMap");
    first ??= readTheme(themeXml, masterMap);
    if (whyNotFull) break; // the colours and fonts are all that is needed
    await lookAt(masterRels);
    for (const rel of masterRels.filter((r) => r.type === "slideLayout" && pkg.has(r.target))) {
      const layout = (await pkg.xml(rel.target)).documentElement;
      // A layout may swap light and dark for itself.
      const theme = readTheme(themeXml, child(layout, "clrMapOvr", "overrideClrMapping") ?? masterMap);
      const rels = await pkg.rels(rel.target);
      await lookAt(rels);
      const reader = { theme, scale, pictureNumber, faint };
      const behind = background(layout, rels, reader) ?? background(master, masterRels, reader) ?? { colours: [theme.colour("bg1")], picture: null, approximate: false };
      const base = pageColour(behind, theme);
      const own = drawnBehind(layout, rels, reader, base.page);
      const inherited = attr(layout, "showMasterSp") === "0" ? { art: [], notShown: 0, boxes: [] } : drawnBehind(master, masterRels, reader, base.page);
      const drawn = [...inherited.boxes, ...own.boxes];
      const place = findPlaces(layout, master, theme, scale, drawn);
      if (!place) continue;
      const { page, panel, clutter } = place.fits.cover === undefined ? behindWords(place.frame, drawn, base) : { page: base.page, panel: undefined, clutter: 0 };
      const { colours, links } = linked(lookColours({ page, ink: theme.colour("tx1"), accent: theme.colour("accent1"), accent2: theme.colour("accent2") }), theme);
      const table = tableLook(styles, theme, colours);
      place.frame.marker.colour = readable(page, [colours.accent, colours.ink]);
      layouts.push({
        part: rel.target,
        name: attr(child(layout, "cSld"), "name") || "Unnamed layout",
        master: m,
        slots: place.slots,
        fits: place.fits,
        clutter,
        frame: { ...place.frame, ...(panel ? { panel } : {}) },
        art: [
          { kind: "rect", box: { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H }, fill: base.page, line: null },
          ...(behind.picture !== null ? [{ kind: "picture" as const, box: { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H }, picture: behind.picture }] : []),
          ...inherited.art,
          ...own.art,
        ],
        notShown: inherited.notShown + own.notShown + (behind.approximate ? 1 : 0),
        fonts: theme.fonts,
        colours,
        table,
        links,
      });
    }
  }
  const theme = first!;
  if (!whyNotFull && !layouts.some((l) => l.fits.cover === undefined)) whyNotFull = "none of its layouts has a title with room for a table below it";

  const band = theme.colour("dk2");
  return {
    version: READING_VERSION,
    fonts: theme.fonts,
    colours: lookColours({ page: "FFFFFF", ink: theme.colour("dk1"), accent: theme.colour("accent1"), accent2: theme.colour("accent2") }),
    band: { fill: band, ink: readable(band, ["FFFFFF", "1A1A1A"]) },
    scale,
    pictures,
    layouts: whyNotFull ? [] : layouts,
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

type Tone = { hex: string; alpha: number }; // alpha: 1 is solid, 0 is invisible
type Theme = {
  colour: (name: string) => string;
  pick: (node: Element | null) => string | null;
  /** Every colour a fill uses, with how solid it is. Null when it can't be told, such as a photo. */
  tones: (fill: Element | null, placeholder?: string) => Tone[] | null;
  /** The ready-made backgrounds of the theme. A slide's background can name one by number. */
  backdrops: Element[];
  fonts: { heading: string; body: string }; font: (name: string | null) => string | null;
};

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
  const isColour = (e: Element) => ["srgbClr", "schemeClr", "sysClr", "prstClr"].includes(e.localName!);
  const pick = (node: Element | null) => hexOf(children(node).find(isColour));
  /** `placeholder` is the colour a ready-made fill is used with. */
  const hexOf = (c: Element | undefined, placeholder?: string): string | null => {
    if (!c) return null;
    const val = attr(c, "val") ?? "";
    const given = c.localName === "schemeClr" && val === "phClr";
    if (given && !placeholder) return null;
    let hex = given ? placeholder! : c.localName === "schemeClr" ? colour(val) : c.localName === "sysClr" ? (attr(c, "lastClr") ?? "000000") : c.localName === "prstClr" ? ({ white: "FFFFFF", black: "000000" }[val] ?? "808080") : val;
    if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
    const share = (name: string) => (child(c, name) ? num(child(c, name), "val") / 100000 : null);
    const [mod, off, shade, tint] = ["lumMod", "lumOff", "shade", "tint"].map(share);
    if (mod !== null || off !== null) hex = withLightness(hex, mod ?? 1, off ?? 0);
    if (shade !== null) hex = blendLight("000000", hex, shade);
    if (tint !== null) hex = blendLight("FFFFFF", hex, tint);
    return hex.toUpperCase();
  };
  const tones = (fill: Element | null, placeholder?: string): Tone[] | null => {
    // A picture in two tones ("duotone") only holds colours between those two.
    const found = fill?.localName === "solidFill" ? children(fill) : fill?.localName === "gradFill" ? children(child(fill, "gsLst"), "gs").flatMap((g) => children(g)) : fill?.localName === "blipFill" ? children(child(fill, "blip", "duotone")) : [];
    const list = found.filter(isColour).map((c) => ({ hex: hexOf(c, placeholder), alpha: child(c, "alpha") ? num(child(c, "alpha"), "val") / 100000 : 1 }));
    return list.length && list.every((t) => t.hex) ? (list as Tone[]) : null;
  };
  const fontOf = (which: string) => cleanFont(attr(child(elements, "fontScheme", which, "latin"), "typeface")) ?? "Calibri";
  const fonts = { heading: fontOf("majorFont"), body: fontOf("minorFont") };
  const font = (name: string | null) => (name?.startsWith("+mj") ? fonts.heading : name?.startsWith("+mn") ? fonts.body : cleanFont(name));
  return { colour, pick, tones, backdrops: children(child(elements, "fmtScheme", "bgFillStyleLst")), fonts, font };
}

/** A font name goes into the page's styling, so only plain names are taken. */
const cleanFont = (name: string | null | undefined) => (name && /^[\p{L}\p{N} ._-]{1,60}$/u.test(name) ? name : null);

function boxOf(xfrm: Element | null, scale: number): Box | null {
  const off = child(xfrm, "off");
  const ext = child(xfrm, "ext");
  const [x, y, w, h] = [num(off, "x"), num(off, "y"), num(ext, "cx"), num(ext, "cy")].map((v) => v / EMU / scale);
  return [x, y, w, h].every(Number.isFinite) && (w > 0 || h > 0) ? { x, y, w, h } : null;
}

type Reader = { theme: Theme; scale: number; pictureNumber: (part: string) => number | null; faint: Map<string, Tone | null> };
type Rels = Awaited<ReturnType<PptxPackage["rels"]>>;
const pictureOf = (fill: Element | null, rels: Rels, r: Reader) => {
  const id = attr(child(fill, "blip"), "r:embed");
  const rel = rels.find((x) => x.id === id && !x.external);
  return rel ? r.pictureNumber(rel.target) : null;
};

/** `colours` holds every colour of a background that changes across the page, or null when it can't be told. */
type Background = { colours: string[] | null; picture: number | null; approximate: boolean };

function background(part: Element, rels: Rels, r: Reader): Background | null {
  const bg = child(part, "cSld", "bg");
  if (!bg) return null;
  const ref = child(bg, "bgRef");
  const fill = ref ? (r.theme.backdrops[num(ref, "idx") - 1001] ?? null) : (children(child(bg, "bgPr")).find((f) => ["solidFill", "gradFill", "blipFill"].includes(f.localName!)) ?? null);
  const plain = r.theme.pick(ref);
  const colours = r.theme.tones(fill, plain ?? undefined)?.map((t) => t.hex) ?? null;
  const picture = !ref && fill?.localName === "blipFill" ? pictureOf(fill, rels, r) : null;
  if (ref && !fill) return { colours: plain ? [plain] : null, picture: null, approximate: true };
  return { colours, picture, approximate: fill?.localName !== "solidFill" && picture === null };
}

/**
 * The colour the words are checked against. When a background shades from one colour to another and the template's
 * text can be read on all of it, that is its middle colour, and no plain block is needed. Otherwise the words are
 * `busy`, and the plain block takes the background's own easiest colour, so it blends in.
 */
function pageColour({ colours, picture }: Background, theme: Theme): { page: string; busy: boolean } {
  const ink = theme.colour("tx1");
  const plain = theme.colour("bg1");
  if (!colours) return { page: plain, busy: true };
  if (colours.length === 1) return { page: colours[0], busy: picture !== null };
  const [hardest, easiest] = [colours.reduce((x, y) => (contrast(y, ink) < contrast(x, ink) ? y : x)), colours.reduce((x, y) => (contrast(y, ink) > contrast(x, ink) ? y : x))];
  if (contrast(hardest, ink) >= 4.5) return { page: average(colours), busy: false };
  return { page: contrast(easiest, ink) >= 4.5 ? easiest : plain, busy: true };
}

/** The logo, lines and blocks of a design that the screen can draw. Anything else is counted, not guessed. */
function drawnBehind(part: Element, rels: Rels, r: Reader, page: string): { art: Art[]; notShown: number; boxes: Drawn[] } {
  const art: Art[] = [];
  const boxes: Drawn[] = []; // where everything sits, drawn or not
  let notShown = 0;
  for (const { node, within } of ungrouped(child(part, "cSld", "spTree"), r.scale)) {
    if (["nvGrpSpPr", "grpSpPr", "extLst"].includes(node.localName!)) continue;
    if (child(node, "nvSpPr", "nvPr", "ph") || child(node, "nvPicPr", "nvPr", "ph")) continue; // a box for words, not decoration
    const shape = child(node, "spPr");
    const stated = boxOf(child(shape, "xfrm") ?? child(node, "grpSpPr", "xfrm"), r.scale);
    const box = stated && within(stated);
    const none = child(shape, "noFill") !== null || node.localName === "cxnSp" || attr(child(node, "nvSpPr", "cNvSpPr"), "txBox") === "1";
    const filling = children(shape).find((f) => ["solidFill", "gradFill", "blipFill", "pattFill"].includes(f.localName!)) ?? null;
    const styled = none ? null : r.theme.pick(child(node, "style", "fillRef"));
    const tones = filling ? r.theme.tones(filling) : styled ? [{ hex: styled, alpha: 1 }] : null;
    const seen: Drawn | null = box && { box, fill: null, tones };
    if (seen) boxes.push(seen);
    const turned = Boolean(num(child(shape, "xfrm"), "rot"));
    if (node.localName === "pic") {
      const file = rels.find((x) => x.id === attr(child(node, "blipFill", "blip"), "r:embed"))?.target;
      const tone = file ? r.faint.get(file) : null;
      if (seen && tone) seen.tones = [tone];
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
    const gradient = filling?.localName === "gradFill";
    if (gradient) notShown++; // drawn in its first colour only
    const fill = tones ? mix(page, tones[0].hex, tones[0].alpha) : null;
    const line = child(shape, "ln", "noFill") ? null : (r.theme.pick(child(shape, "ln", "solidFill")) ?? (node.localName === "cxnSp" ? r.theme.pick(child(node, "style", "lnRef")) : null));
    if (outline !== "ellipse" && !gradient && tones?.[0].alpha === 1) seen!.fill = fill;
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

/**
 * Something the design draws. `fill` is its colour when that is one solid colour all over its place. `tones` are all
 * the colours in it, or null when they can't be told.
 */
type Drawn = { box: Box; fill: string | null; tones: Tone[] | null };
/** Whether it stands out from the page. Nearly the same colour, or nearly see-through, doesn't. */
const standsOut = (d: Drawn, page: string) => !d.tones || d.tones.some((t) => contrast(mix(page, t.hex, t.alpha), page) > 1.25);

/** Every shape, also those inside groups. `within` turns a place inside the group into a place on the slide. */
function ungrouped(tree: Element | null, scale: number, within: (b: Box) => Box = (b) => b, depth = 0): { node: Element; within: (b: Box) => Box }[] {
  return children(tree).flatMap((node) => {
    const xfrm = node.localName === "grpSp" ? child(node, "grpSpPr", "xfrm") : null;
    const outer = boxOf(xfrm, scale);
    const [x, y, w, h] = [num(child(xfrm, "chOff"), "x"), num(child(xfrm, "chOff"), "y"), num(child(xfrm, "chExt"), "cx"), num(child(xfrm, "chExt"), "cy")].map((v) => v / EMU / scale);
    const turned = Boolean(num(xfrm, "rot")) || attr(xfrm, "flipH") === "1" || attr(xfrm, "flipV") === "1";
    if (!outer || turned || depth > 5 || !(w > 0) || !(h > 0)) return [{ node, within }]; // a turned group counts as one shape
    const place = (b: Box) => within({ x: outer.x + ((b.x - x) * outer.w) / w, y: outer.y + ((b.y - y) * outer.h) / h, w: (b.w * outer.w) / w, h: (b.h * outer.h) / h });
    return ungrouped(node, scale, place, depth + 1);
  });
}

/** How much of an area something covers, from 0 to 1. */
const share = (b: Box, area: Box) => (Math.max(0, Math.min(b.x + b.w, area.x + area.w) - Math.max(b.x, area.x)) * Math.max(0, Math.min(b.y + b.h, area.y + area.h) - Math.max(b.y, area.y))) / (area.w * area.h);

/**
 * What the words will sit on. If a plain block of the design holds the whole area, that is the page. If something else
 * lies there, such as a picture, a plain block is needed in front of it to keep the words readable. Shapes that hardly
 * stand out from the page don't count.
 */
function behindWords(frame: Frame, drawn: Drawn[], base: { page: string; busy: boolean }): { page: string; panel?: Box; clutter: number } {
  const c = frame.content;
  const last = frame.ownFooter ? frame.footnote : frame.footer; // A2IK's own small print needs the plain block too
  const area = { x: c.x, y: c.y, w: c.w, h: last.y + last.h - c.y };
  const holds = (b: Box) => b.x <= area.x + 0.05 && b.y <= area.y + 0.05 && b.x + b.w >= area.x + area.w - 0.05 && b.y + b.h >= area.y + area.h - 0.05;
  const overlaps = (b: Box) => b.w > 0 && b.h > 0 && b.x < area.x + area.w && b.x + b.w > area.x && b.y < area.y + area.h && b.y + b.h > area.y;
  let { page, busy } = base;
  let clutter = busy ? 1 : 0;
  for (const d of drawn) {
    if (!overlaps(d.box)) continue;
    if (d.fill && holds(d.box)) [page, busy, clutter] = [d.fill, false, 0];
    else if (standsOut(d, page)) {
      busy = true;
      clutter += share(d.box, area);
    }
  }
  // The title has no plain block behind it, so anything drawn there counts too.
  for (const d of drawn) if (standsOut(d, page) && !(d.fill && holds(d.box))) clutter += share(d.box, frame.title);
  clutter = Math.round(clutter * 100) / 100;
  if (!busy) return { page, clutter };
  return { page, clutter, panel: { x: area.x - 0.12, y: area.y - 0.06, w: area.w + 0.24, h: area.h + 0.1 } };
}

/** Distance for choosing a theme step. A grey counts as further away from a colour, so a teal page keeps teal tiles. */
const far = (step: string, hex: string) => distance(step, hex) + (colourfulness(hex) > 12 && colourfulness(step) < colourfulness(hex) / 2 ? 20 : 0);
const BAR = 1.5; // how far a chart colour must stand out; low, because the template's designer chose these colours
const THEME_NAMES = ["tx1", "bg1", "accent1", "accent2", "tx2", "bg2"]; // the first wins when two are the same colour
/** PowerPoint's own "lighter" and "darker" steps: multiply the lightness, then add to it. */
const STEPS: [number, number][] = [[1, 0], [0.5, 0], [0.65, 0], [0.75, 0], [0.85, 0], [0.95, 0], [0.9, 0.1], [0.75, 0.25], [0.65, 0.35], [0.6, 0.4], [0.5, 0.5], [0.4, 0.6], [0.2, 0.8], [0.15, 0.85], [0.05, 0.95]];

/**
 * Writes A2IK's colours as the template's ("accent 1, 80% lighter"), so the slides follow the theme when someone
 * changes it in PowerPoint. The quieter greys and tints move to the nearest such step that can still be read.
 * Red, amber and green stay fixed, because they carry meaning.
 */
function linked(c: LookColours, theme: Theme): { colours: LookColours; links: Record<string, ThemeColour> } {
  const steps = THEME_NAMES.flatMap((name) => STEPS.map(([mod, off]) => ({ hex: withLightness(theme.colour(name), mod, off), link: off || mod !== 1 ? { name, mod, off } : { name } })));
  const fixed = new Set([c.good, c.warning, c.critical, c.criticalBar, c.info, c.warningSolid, c.warningInk]);
  const links: Record<string, ThemeColour> = {};
  /** The nearest step no further away than `reach`. Reach 0 means only the very same colour. `only` keeps to one theme colour. */
  const follow = (hex: string, reach = 0, fine: (step: string) => boolean = () => true, only?: string): string => {
    const near = steps.filter((s) => (!only || s.link.name === only) && !fixed.has(s.hex) && distance(s.hex, hex) <= reach && fine(s.hex)).sort((a, b) => far(a.hex, hex) - far(b.hex, hex))[0];
    if (!near) return hex;
    links[near.hex] ??= near.link;
    return near.hex;
  };
  const page = follow(c.page);
  const ink = follow(c.ink);
  const accent = follow(c.accent);
  const accent2 = follow(c.accent2);
  const seen = (s: string) => contrast(s, page) >= BAR;
  const surface = follow(c.surface, 40, (s) => contrast(ink, s) >= 4.5);
  return {
    links,
    colours: {
      ...c, page, ink, accent, accent2, surface,
      tint: follow(c.tint, 40, (s) => contrast(ink, s) >= 4.5),
      bars: [follow(visible(c.accent, c.page, c.ink, BAR), 200, seen, "accent1"), follow(visible(c.accent2, c.page, c.ink, BAR), 200, seen, "accent2")],
      line: follow(c.line, 60, (s) => contrast(s, page) >= contrast(c.line, page) * 0.9),
      muted: follow(readable(surface, [c.muted, ink]), 60, (s) => contrast(s, surface) >= 4.5 && contrast(s, page) >= 4.5),
      accentInk: follow(c.accentInk, 90, (s) => contrast(s, accent) >= 4.5),
      figure: follow(readable(surface, [c.figure, ink])),
    },
  };
}

/** The table style the template uses for new tables, or PowerPoint's usual one when the template doesn't describe its own. */
function tableLook(styles: Element | null, theme: Theme, colours: LookColours): TemplateLayout["table"] {
  const id = attr(styles, "def");
  const style = children(styles, "tblStyle").find((s) => attr(s, "styleId") === id) ?? null;
  const part = (name: string) => ({
    fill: child(style, name, "tcStyle", "fill") && theme.pick(child(style, name, "tcStyle", "fill", "solidFill")),
    ink: theme.pick(child(style, name, "tcTxStyle")),
    line: theme.pick(child(style, name, "tcStyle", "tcBdr", "insideH", "ln", "solidFill")),
  });
  const accent = theme.colour("accent1");
  const [whole, band, heading] = style
    ? [part("wholeTbl"), part("band1H"), part("firstRow")]
    : [{ fill: blendLight("FFFFFF", accent, 0.2), ink: theme.colour("dk1"), line: theme.colour("lt1") }, { fill: blendLight("FFFFFF", accent, 0.4) }, { fill: accent, ink: theme.colour("lt1") }];
  const behind = [...new Set([whole.fill ?? colours.page, band.fill ?? whole.fill ?? colours.page])];
  const ink = readable(behind, [whole.ink ?? theme.colour("tx1"), "1A1A1A", "FFFFFF"]);
  const headingFill = heading.fill ?? whole.fill;
  const headingInk = readable(headingFill ?? colours.page, [heading.ink ?? ink, "FFFFFF", "1A1A1A"], 3);
  return {
    id: style ? id! : MEDIUM_STYLE_2,
    stated: { heading: heading.ink !== headingInk, rows: whole.ink !== ink },
    heading: { fill: headingFill, ink: headingInk },
    band: band.fill,
    fill: whole.fill,
    line: whole.line ?? colours.line,
    colours: { ink, muted: readable(behind, [colours.muted, ink]), ...statusInk(behind) },
  };
}

const wordsIn = (node: Element) =>
  children(child(node, "txBody"), "p")
    .map((p) => children(p, "r").map((r) => child(r, "t")?.textContent ?? "").join(""))
    .join(" ")
    .trim()
    .slice(0, 200);

type Placeholder = { node: Element; type: string; idx: string | null; sideways: boolean };
const placeholders = (part: Element): Placeholder[] =>
  children(child(part, "cSld", "spTree"), "sp").flatMap((node) => {
    const ph = child(node, "nvSpPr", "nvPr", "ph");
    return ph ? [{ node, type: attr(ph, "type") || "obj", idx: attr(ph, "idx"), sideways: attr(ph, "orient") === "vert" }] : [];
  });
const FOR_CONTENT = ["obj", "tbl", "chart"]; // the boxes PowerPoint lets a table or chart go into

type Places = Pick<TemplateLayout, "slots" | "fits"> & { frame: Frame };

/**
 * Where the title, the content and the small print go on a layout, and what the layout is made for. A box a layout
 * doesn't state is the master's. Null when the layout can't hold an A2IK slide.
 */
function findPlaces(layout: Element, master: Element, theme: Theme, scale: number, drawn: Drawn[]): Places | null {
  const own = placeholders(layout);
  if (own.some((p) => p.sideways)) return null; // made for text written from top to bottom
  const parent = placeholders(master);
  const place = (node: Element | null | undefined) => {
    const box = boxOf(child(node, "spPr", "xfrm"), scale);
    return box && box.w > 0 && box.h > 0 ? box : null;
  };
  const above = (p: Placeholder) => parent.find((m) => m.type === ({ ctrTitle: "title", subTitle: "body", obj: "body", tbl: "body", chart: "body" }[p.type] ?? p.type))?.node ?? null;
  /** The box and text style of a placeholder: what the layout says, then the master. */
  const styled = (p: Placeholder | undefined, usual: number): BoxStyle | undefined => {
    const box = p && (place(p.node) ?? place(above(p)));
    if (!box) return undefined;
    const base = { title: "titleStyle", ctrTitle: "titleStyle", subTitle: "bodyStyle" }[p.type];
    const levels = [child(p.node, "txBody", "lstStyle", "lvl1pPr"), child(above(p), "txBody", "lstStyle", "lvl1pPr"), base ? child(master, "txStyles", base, "lvl1pPr") : null];
    const first = <T>(read: (level: Element) => T | null) => levels.reduce<T | null>((found, l) => found ?? (l ? read(l) : null), null);
    const align = first((l) => attr(l, "algn"));
    const anchor = attr(child(p.node, "txBody", "bodyPr"), "anchor") ?? attr(child(above(p), "txBody", "bodyPr"), "anchor");
    return {
      x: box.x + 0.1, y: box.y + 0.05, w: box.w - 0.2, h: box.h - 0.1, // PowerPoint leaves a small margin inside every text box
      size: Math.round((first((l) => Number(attr(child(l, "defRPr"), "sz")) || null) ?? usual) / 10 / scale) / 10,
      colour: first((l) => theme.pick(child(l, "defRPr", "solidFill"))) ?? theme.colour("tx1"),
      bold: first((l) => attr(child(l, "defRPr"), "b")) === "1",
      align: align === "ctr" ? "center" : align === "r" ? "right" : "left",
      valign: anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top",
    };
  };
  const ref = (p: Placeholder) => ({ type: p.type === "obj" ? null : p.type, idx: p.idx });
  const titleBox = own.find((p) => p.type === "title" || p.type === "ctrTitle");
  const title = styled(titleBox, 4400);
  if (!titleBox || !title) return null;

  const subtitleBox = own.find((p) => p.type === "subTitle");
  if (attr(layout, "type") === "title" || titleBox.type === "ctrTitle") {
    const nowhere = { x: 0, y: 0, w: 0, h: 0 };
    return {
      slots: { title: ref(titleBox), ...(subtitleBox ? { subtitle: ref(subtitleBox) } : {}) },
      fits: { cover: subtitleBox ? 0 : 1 },
      frame: { title, subtitle: styled(subtitleBox, 2400), marker: { ...nowhere, colour: title.colour }, footer: nowhere, badge: nowhere, footnote: nowhere, content: nowhere },
    };
  }
  if (title.w < SLIDE_W * 0.4 || title.y + title.h > SLIDE_H * 0.4) return null;

  // The small print: in the template's own footer when it is large enough to read, otherwise in a line above it.
  const upright = (p: Placeholder) => !num(child(p.node, "spPr", "xfrm"), "rot") && !num(child(above(p), "spPr", "xfrm"), "rot");
  const small = (type: string, w: number, where: (b: Box) => boolean) => {
    const p = own.find((x) => x.type === type);
    const s = styled(p, 1200);
    return p && s && s.w >= w && s.h >= 0.15 && upright(p) && where(s) ? { ref: ref(p), style: s } : null;
  };
  const footer = small("ftr", 2.5, (b) => b.y > SLIDE_H * 0.8);
  const lowest = [...own, ...parent].filter((p) => ["dt", "ftr", "sldNum"].includes(p.type)).map((p) => place(p.node)?.y).filter((y): y is number => y !== undefined && y > SLIDE_H * 0.8);
  // A strip across the bottom belongs to the design, so the words stop above it.
  const strips = drawn.filter((d) => d.fill && d.box.h > 0 && d.box.w >= SLIDE_W * 0.5 && d.box.y > SLIDE_H * 0.8).map((d) => d.box.y);
  const foot = Math.min(SLIDE_H - 0.35, ...lowest, ...strips);
  const footerY = foot - 0.3;
  const footnoteY = (footer ? foot : footerY) - 0.32;

  // The boxes for content, left to right. Only those with real room count.
  const inner = own.filter((p) => !["title", "dt", "ftr", "sldNum"].includes(p.type));
  const boxes = inner
    .filter((p) => FOR_CONTENT.includes(p.type))
    .flatMap((p) => { const box = place(p.node) ?? place(above(p)); return box ? [{ p, box: { ...box, h: Math.min(box.y + box.h, footnoteY - 0.05) - box.y } }] : []; })
    .filter(({ box }) => box.h >= 3 && box.w >= SLIDE_W * 0.3)
    .sort((a, b) => a.box.x - b.box.x);
  const wide = boxes.find(({ box }) => box.w >= SLIDE_W * 0.6);
  const [left, right] = boxes;
  const pair = !wide && boxes.length === 2 && Math.abs(left.box.y - right.box.y) < 0.3 && right.box.x >= left.box.x + left.box.w - 0.05;

  const slots: Places["slots"] = { title: ref(titleBox), ...(footer ? { footer: footer.ref } : {}) };
  const fits: Places["fits"] = {};
  let content: Box;
  let columns: [Box, Box] | undefined;
  if (wide) {
    content = wide.box;
    slots.content = ref(wide.p);
    fits.content = inner.length - 1;
  } else if (pair) {
    const y = Math.max(left.box.y, right.box.y);
    const h = Math.min(left.box.y + left.box.h, right.box.y + right.box.h) - y;
    columns = [{ ...left.box, y, h }, { ...right.box, y, h }];
    content = { x: left.box.x, y, w: right.box.x + right.box.w - left.box.x, h };
    Object.assign(slots, { left: ref(left.p), right: ref(right.p) });
    fits.two = inner.length - 2;
  } else {
    const body = place(parent.find((p) => p.type === "body" || p.type === "obj")?.node);
    const x = Math.max(0.2, body?.x ?? title.x);
    const top = title.y + title.h + 0.17;
    content = { x, y: top, w: Math.min(SLIDE_W - 0.2, body ? body.x + body.w : title.x + title.w) - x, h: footnoteY - 0.05 - top };
    if (content.h < 3.4) return null;
    fits.plain = inner.length;
  }
  if (content.w < SLIDE_W * 0.6) return null;
  // The number may be anywhere the design wants it, such as a tag at the top, but not over the title or the content.
  const apart = (a: Box, b: Box) => a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h;
  const number = small("sldNum", 0.2, (b) => apart(b, title) && apart(b, content));
  if (number) slots.number = number.ref;
  const { x, w } = content;
  const edge = x + w;
  return {
    slots,
    fits,
    frame: {
      title,
      marker: { x, y: footerY, w: 2.9, h: 0.25, colour: title.colour },
      footer: { x: x + 3, y: footerY, w: w - 3, h: 0.25 },
      badge: { x: edge - 2, y: footnoteY + 0.015, w: 2, h: 0.25 },
      footnote: { x, y: footnoteY, w: w - 2.1, h: 0.28 },
      content,
      ...(columns ? { columns } : {}),
      ...(footer ? { ownFooter: footer.style } : {}),
      ...(number ? { ownNumber: number.style } : {}),
    },
  };
}
