import path from "node:path";
import JSZip from "jszip";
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
      return `<Relationship Id="${escape(r.id)}" Type="${type}" Target="${escape(target)}"${r.external ? ' TargetMode="External"' : ""}/>`;
    })
    .join("")}</Relationships>`;
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** What kind of file each part is, as listed in a PowerPoint file's own index. */
async function contentTypes(pkg: PptxPackage) {
  const root = (await pkg.xml("[Content_Types].xml")).documentElement;
  const defaults = new Map(children(root, "Default").map((d) => [d.getAttribute("Extension")!.toLowerCase(), d.getAttribute("ContentType")!]));
  const overrides = new Map(children(root, "Override").map((o) => [o.getAttribute("PartName")!.slice(1), o.getAttribute("ContentType")!]));
  return (part: string) => overrides.get(part) ?? defaults.get(part.split(".").at(-1)!.toLowerCase()) ?? "application/xml";
}

export async function putIntoTemplate(deck: Uint8Array, template: Uint8Array, layoutPart: string): Promise<Buffer> {
  const [from, into] = await Promise.all([PptxPackage.open(deck), PptxPackage.open(template)]);
  const [deckType, templateType] = await Promise.all([contentTypes(from), contentTypes(into)]);
  const out = new JSZip();
  const types = new Map<string, string>();
  const put = (part: string, data: Buffer | string, type: string) => {
    out.file(part, data);
    types.set(part, type);
  };

  /** Copy a part and everything it points at. `rename` gives a part its new name; `redirect` can replace a link. */
  async function copy(pkg: PptxPackage, start: string, typeOf: (part: string) => string, rename: (part: string) => string, redirect: (r: Rel) => Rel | null = (r) => r) {
    const queue = [start];
    while (queue.length) {
      const part = queue.pop()!;
      if (types.has(rename(part))) continue;
      put(rename(part), await pkg.bytes(part), typeOf(part));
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

  // 2. The slides with their charts and notes, from A2IK's deck. A name the design already uses gets "a2ik-" in front.
  const taken = new Set(types.keys());
  const renamed = (part: string) => (taken.has(part) ? path.posix.join(path.posix.dirname(part), `a2ik-${path.posix.basename(part)}`) : part);
  const layout = (r: Rel): Rel => (r.type === "slideLayout" ? { ...r, target: layoutPart } : r);
  const deckRels = await from.rels(PRESENTATION);
  const byId = new Map(deckRels.map((r) => [r.id, r]));
  const ids = children(child((await from.xml(PRESENTATION)).documentElement, "sldIdLst"), "sldId").map((s) => s.getAttribute("r:id")!);
  const slides = ids.map((id) => byId.get(id)!.target);
  for (const slide of slides) await copy(from, slide, deckType, renamed, layout);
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
      .map(([part, type]) => `<Override PartName="/${escape(part)}" ContentType="${escape(type)}"/>`)
      .join("")}</Types>`,
  );
  return out.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
