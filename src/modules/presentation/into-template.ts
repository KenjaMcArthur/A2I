import path from "node:path";
import JSZip from "jszip";
import type { Shape } from "./draw-slide";
import type { Look } from "./look";
import { escapeXml, filledXml, followTheme, isFilled } from "./slot-xml";
import { MEDIUM_STYLE_2, withMediumStyle2 } from "./table-style";
import { child, children, parseXml, PptxPackage, relsName, writeXml, type Rel } from "./pptx-package";

/**
 * Puts A2IK's finished slides inside an uploaded template (decision D-37). PptxGenJS can only write new files, so this
 * builds one file out of two: the design from the template, the slides from A2IK's own deck.
 * Only what the slides or the design point at is copied. The template's own slides, comments, notes, properties and
 * anything else stay behind, so none of their contents can leave in an exported deck.
 */
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PML = "http://schemas.openxmlformats.org/presentationml/2006/main";
const MAIN = "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";
const PRESENTATION = "ppt/presentation.xml";
/** What the template's presentation file may keep pointing at. Slides, comments and custom data are left out. */
const KEEP = new Set(["slideMaster", "theme", "presProps", "tableStyles", "font"]);
/** Parts of the presentation file that name things left behind; PowerPoint would report the file as damaged. */
const REMOVE = new Set(["sldIdLst", "notesMasterIdLst", "handoutMasterIdLst", "custShowLst", "custDataLst", "photoAlbum", "modifyVerifier", "extLst", "smartTags"]);

const relsXml = (rels: Rel[], from: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels
    .map((r) => {
      const target = r.external ? r.target : from ? path.posix.relative(path.posix.dirname(from), r.target) : r.target;
      const type = r.type === "core-properties" ? "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" : `${REL}/${r.type}`;
      return `<Relationship Id="${escapeXml(r.id)}" Type="${type}" Target="${escapeXml(target)}"${r.external ? ' TargetMode="External"' : ""}/>`;
    })
    .join("")}</Relationships>`;

/** What kind of file each part is, as listed in a PowerPoint file's own index. */
async function contentTypes(pkg: PptxPackage) {
  const root = (await pkg.xml("[Content_Types].xml")).documentElement;
  const defaults = new Map(children(root, "Default").map((d) => [d.getAttribute("Extension")!.toLowerCase(), d.getAttribute("ContentType")!]));
  const overrides = new Map(children(root, "Override").map((o) => [o.getAttribute("PartName")!.slice(1), o.getAttribute("ContentType")!]));
  return (part: string) => overrides.get(part) ?? defaults.get(part.split(".").at(-1)!.toLowerCase()) ?? "application/xml";
}

/** One finished slide: its look (which names the layout) and the shapes on it, in the order they were painted. */
export type PlacedSlide = { look: Look; shapes: Shape[] };
/** The name a shape carries until its final version is written. */
export const shapeMark = (i: number) => `a2ik-shape-${i}`;

/**
 * Fills the template's own boxes on one slide, and makes everything else follow its colours and font. `swap` is the
 * layout's own exchange of light and dark, which PowerPoint expects on its slides too.
 */
function finishSlide(xml: string, { look, shapes }: PlacedSlide, scale: number, swap: string | undefined): string {
  const done = xml.replace(/<p:(sp|graphicFrame)>[\s\S]*?<\/p:\1>/g, (whole) => {
    const id = Number(whole.match(/<p:cNvPr id="(\d+)"/)?.[1]);
    const shape = shapes[Number(whole.match(/ name="a2ik-shape-(\d+)"/)?.[1])];
    if (!shape || !isFilled(shape, look)) return whole;
    return filledXml(shape, id, look, scale, whole.match(/<a:graphic[ >][\s\S]*<\/a:graphic>/)?.[0] ?? null);
  });
  let id = 0;
  return followTheme(done, look)
    .replace(/<p:cNvPr id="\d+"/g, () => `<p:cNvPr id="${++id}"`) // every number on a slide is used once
    .replace(/ name="a2ik-shape-(\d+)"/g, (_, n: string) => ` name="A2IK ${Number(n) + 1}"`)
    .replace(/<p:clrMapOvr>[\s\S]*?<\/p:clrMapOvr>/, () => swap ?? "<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>");
}

export async function putIntoTemplate(deck: Uint8Array, template: Uint8Array, placed: PlacedSlide[], scale: number): Promise<Buffer> {
  const [from, into] = await Promise.all([PptxPackage.open(deck), PptxPackage.open(template)]);
  const [deckType, templateType] = await Promise.all([contentTypes(from), contentTypes(into)]);
  const out = new JSZip();
  const types = new Map<string, string>();
  const put = (part: string, data: Buffer | string, type: string) => {
    out.file(part, data);
    types.set(part, type);
  };

  /** Copy a part and everything it points at. `rename` gives a part its new name; `redirect` can replace a link. */
  async function copy(pkg: PptxPackage, start: string, typeOf: (part: string) => string, rename: (part: string) => string, redirect: (r: Rel) => Rel | null = (r) => r, rewrite?: (part: string, xml: string) => string) {
    const queue = [start];
    while (queue.length) {
      const part = queue.pop()!;
      if (types.has(rename(part))) continue;
      const data = await pkg.bytes(part);
      put(rename(part), rewrite && part.endsWith(".xml") ? rewrite(part, data.toString("utf8")) : data, typeOf(part));
      const rels: Rel[] = [];
      for (const r of await pkg.rels(part)) {
        const kept = redirect(r);
        if (!kept) continue;
        if (kept !== r || r.external) rels.push(kept);
        else {
          rels.push({ ...r, target: rename(r.target) });
          queue.push(r.target);
        }
      }
      if (rels.length) out.file(relsName(rename(part)), relsXml(rels, rename(part)));
    }
  }

  // 1. The design, from the template.
  const same = (part: string) => part;
  const design = (await into.rels(PRESENTATION)).filter((r) => KEEP.has(r.type) && !r.external && into.has(r.target));
  for (const r of design) await copy(into, r.target, templateType, same);

  // Tables use the template's own table style, or PowerPoint's usual one, which is then described in the file.
  if (placed.some((p) => p.look.table.id === MEDIUM_STYLE_2)) {
    const styles = design.find((r) => r.type === "tableStyles") ?? { id: "a2ikTableStyles", type: "tableStyles", target: "ppt/tableStyles.xml", external: false };
    const list = types.has(styles.target) ? (await into.bytes(styles.target)).toString("utf8") : null;
    if (!list) design.push(styles);
    put(styles.target, withMediumStyle2(list), "application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml");
  }

  // 2. The slides with their charts and notes, from A2IK's deck. A name the design already uses gets "a2ik-" in front.
  const taken = new Set(types.keys());
  const renamed = (part: string) => (taken.has(part) ? path.posix.join(path.posix.dirname(part), `a2ik-${path.posix.basename(part)}`) : part);
  const deckRels = await from.rels(PRESENTATION);
  const byId = new Map(deckRels.map((r) => [r.id, r]));
  const ids = children(child((await from.xml(PRESENTATION)).documentElement, "sldIdLst"), "sldId").map((s) => s.getAttribute("r:id")!);
  const slides = ids.map((id) => byId.get(id)!.target);
  for (const [i, slide] of slides.entries()) {
    const { look } = placed[i];
    const swap = (await into.bytes(look.layout!.part)).toString("utf8").match(/<p:clrMapOvr>\s*<a:overrideClrMapping[^>]*\/>\s*<\/p:clrMapOvr>/)?.[0];
    const toLayout = (r: Rel): Rel => (r.type === "slideLayout" ? { ...r, target: look.layout!.part } : r);
    const rewrite = (part: string, xml: string) => (part === slide ? finishSlide(xml, placed[i], scale, swap) : part.startsWith("ppt/charts/chart") ? followTheme(xml, look) : xml);
    await copy(from, slide, deckType, renamed, toLayout, rewrite);
  }
  const notesMaster = deckRels.find((r) => r.type === "notesMaster")!.target;
  await copy(from, notesMaster, deckType, renamed);

  // 3. The presentation file: the template's, now listing A2IK's slides.
  const doc = await into.xml(PRESENTATION);
  const root = doc.documentElement;
  for (const node of children(root)) if (REMOVE.has(node.localName!)) root.removeChild(node);
  for (const name of ["showSpecialPlsOnTitleSld", "removePersonalInfoOnSave"]) root.removeAttribute(name);
  const fragment = parseXml(
    `<p:x xmlns:p="${PML}" xmlns:r="${REL}"><p:notesMasterIdLst><p:notesMasterId r:id="a2ikNotes"/></p:notesMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="a2ikSlide${i + 1}"/>`).join("")}</p:sldIdLst></p:x>`,
  ).documentElement;
  const after = child(root, "sldMasterIdLst")!.nextSibling;
  for (const node of children(fragment)) root.insertBefore(doc.importNode(node, true), after);
  put(PRESENTATION, writeXml(doc), MAIN); // a .potx template becomes an ordinary presentation
  out.file(
    relsName(PRESENTATION),
    relsXml([...design, { id: "a2ikNotes", type: "notesMaster", target: renamed(notesMaster), external: false }, ...slides.map((s, i) => ({ id: `a2ikSlide${i + 1}`, type: "slide", target: renamed(s), external: false }))], PRESENTATION),
  );

  // 4. The file's own index and properties (A2IK's, with this copy's reference).
  for (const part of ["docProps/core.xml", "docProps/app.xml"]) put(part, await from.bytes(part), deckType(part));
  out.file(
    "_rels/.rels",
    relsXml(
      [
        { id: "rId1", type: "officeDocument", target: PRESENTATION, external: false },
        { id: "rId2", type: "core-properties", target: "docProps/core.xml", external: false },
        { id: "rId3", type: "extended-properties", target: "docProps/app.xml", external: false },
      ],
      "",
    ),
  );
  out.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...types]
      .map(([part, type]) => `<Override PartName="/${escapeXml(part)}" ContentType="${escapeXml(type)}"/>`)
      .join("")}</Types>`,
  );
  return out.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
