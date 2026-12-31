import JSZip from "jszip";

/**
 * A small made-up company template ("Northbridge", fictional), written by hand so tests can vary it. It has a green
 * theme, a logo, a band at the foot, one usable layout, a title page, and an old slide whose words must never leak.
 * `complete` adds the layouts most real templates have, and `busyFirst` puts another design, full of shapes, before it.
 */
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
export const SECRET = "Old client name that must not leak";

const rels = (list: [string, string, string, boolean?][]) =>
  `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target, external]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"${external ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`;
const xfrm = (x: number, y: number, w: number, h: number) => `<a:xfrm><a:off x="${Math.round(x * 914400)}" y="${Math.round(y * 914400)}"/><a:ext cx="${Math.round(w * 914400)}" cy="${Math.round(h * 914400)}"/></a:xfrm>`;
const box = (id: number, type: string, at = "", idx = "") => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${type} ${id}"/><p:cNvSpPr/><p:nvPr><p:ph${type === "obj" ? "" : ` type="${type}"`}${idx ? ` idx="${idx}"` : ""}/></p:nvPr></p:nvSpPr><p:spPr>${at}</p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:endParaRPr lang="en-GB"/></a:p></p:txBody></p:sp>`;
const tree = (shapes: string) => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree>`;
const style = (name: string, size: number) => `<p:${name}><a:lvl1pPr algn="l"><a:defRPr sz="${size}"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:${name}>`;

type Options = { size?: [number, number]; dark?: boolean; masterRel?: [string, string, string, boolean?]; extraParts?: Record<string, string>; layout?: string; masterShapes?: string; complete?: boolean; busyFirst?: boolean };

export async function sampleTemplate({ size = [13.333, 7.5], dark = false, masterRel, extraParts = {}, layout, masterShapes = "", complete = false, busyFirst = false }: Options = {}): Promise<Buffer> {
  const [w, h] = size;
  const k = w / 13.333;
  const at = (x: number, y: number, bw: number, bh: number) => xfrm(x * k, y * k, bw * k, bh * k);
  const colour = (name: string, hex: string) => `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`;
  const zip = new JSZip();
  const put = (name: string, xml: string) => zip.file(name, HEAD + xml);
  zip.file("[Content_Types].xml", `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${[
    ["presentation", "template.main"], ["slideMasters/slideMaster1", "slideMaster"], ["slideLayouts/slideLayout1", "slideLayout"], ["slideLayouts/slideLayout2", "slideLayout"], ["slides/slide1", "slide"],
  ].map(([part, type]) => `<Override PartName="/ppt/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.${type}+xml"/>`).join("")}<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/></Types>`);
  zip.file("_rels/.rels", rels([["rId1", "officeDocument", "ppt/presentation.xml"]]));
  put("ppt/presentation.xml", `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="${Math.round(w * 914400)}" cy="${Math.round(h * 914400)}"/><p:notesSz cx="6858000" cy="9144000"/><p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"/></p:extLst></p:presentation>`);
  zip.file("ppt/_rels/presentation.xml.rels", rels([["rId1", "slideMaster", "slideMasters/slideMaster1.xml"], ["rId2", "slide", "slides/slide1.xml"], ["rId3", "theme", "theme/theme1.xml"]]));
  put("ppt/theme/theme1.xml", `<a:theme ${NS} name="Northbridge"><a:themeElements><a:clrScheme name="Northbridge">${colour("dk1", "1B2A26")}${colour("lt1", "FFFFFF")}${colour("dk2", "0B5D4B")}${colour("lt2", "E8F1EC")}${colour("accent1", "0B5D4B")}${colour("accent2", "E07A3F")}${["accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"].map((n) => colour(n, "7FB69E")).join("")}</a:clrScheme><a:fontScheme name="Northbridge"><a:majorFont><a:latin typeface="Georgia"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Verdana"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${'<a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
  const logo = `<p:pic><p:nvPicPr><p:cNvPr id="20" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId4"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${at(12, 0.2, 0.9, 0.5)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  const band = `<p:sp><p:nvSpPr><p:cNvPr id="21" name="Band"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${at(0, 7.2, 13.333, 0.3)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="accent1"><a:lumMod val="60000"/><a:lumOff val="40000"/></a:schemeClr></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
  const map = dark ? 'bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2"' : 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"';
  put("ppt/slideMasters/slideMaster1.xml", `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${tree(box(2, "title", at(0.7, 0.4, 11, 0.9)) + box(3, "body", at(0.7, 1.6, 11.9, 4.6)) + box(4, "ftr", at(4, 6.8, 5, 0.3)) + logo + band + masterShapes)}</p:cSld><p:clrMap ${map} accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/><p:sldLayoutId id="2147483650" r:id="rId2"/></p:sldLayoutIdLst><p:txStyles>${style("titleStyle", 3200)}<p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`);
  zip.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "slideLayout", "../slideLayouts/slideLayout2.xml"], ["rId3", "theme", "../theme/theme1.xml"], ["rId4", "image", "../media/image1.png"], ...(masterRel ? [masterRel] : [])]));
  put("ppt/slideLayouts/slideLayout1.xml", `<p:sldLayout ${NS} type="title"><p:cSld name="Title Slide">${tree(box(2, "ctrTitle", at(1, 3, 11, 2)))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  put("ppt/slideLayouts/slideLayout2.xml", layout ?? `<p:sldLayout ${NS} type="titleOnly"><p:cSld name="Title Only">${tree(box(2, "title"))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  for (const n of [1, 2]) zip.file(`ppt/slideLayouts/_rels/slideLayout${n}.xml.rels`, rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]]));
  put("ppt/slides/slide1.xml", `<p:sld ${NS}><p:cSld>${tree(`<p:sp><p:nvSpPr><p:cNvPr id="2" name="x"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>${SECRET}</a:t></a:r></a:p></p:txBody></p:sp>`)}</p:cSld></p:sld>`);
  zip.file("ppt/slides/_rels/slide1.xml.rels", rels([["rId1", "slideLayout", "../slideLayouts/slideLayout2.xml"]]));
  if (complete) {
    const foot = box(8, "ftr", at(4, 6.7, 5, 0.4), "11") + box(9, "sldNum", at(11.6, 6.7, 1, 0.4), "12");
    const more: [string, string, string][] = [
      ["Title and Content", "obj", box(3, "obj", "", "1")],
      ["Two Content", "twoObj", box(3, "obj", at(0.7, 1.6, 5.8, 4.6), "1") + box(4, "obj", at(6.8, 1.6, 5.8, 4.6), "2")],
    ];
    await addParts(zip, "slideLayouts", more.map(([name, type, boxes], i) => [`slideLayout${i + 3}`, `<p:sldLayout ${NS} type="${type}"><p:cSld name="${name}">${tree(box(2, "title") + boxes + foot)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`]));
    await edit(zip, "ppt/slideMasters/_rels/slideMaster1.xml.rels", "</Relationships>", `${[3, 4].map((n) => `<Relationship Id="rId${n + 10}" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout${n}.xml"/>`).join("")}</Relationships>`);
    await edit(zip, "ppt/slideMasters/slideMaster1.xml", "</p:sldLayoutIdLst>", '<p:sldLayoutId id="2147483651" r:id="rId13"/><p:sldLayoutId id="2147483652" r:id="rId14"/></p:sldLayoutIdLst>');
  }
  if (busyFirst) {
    // The first design has a large shape behind everything, in other fonts; its layout is number 9.
    const shape = `<p:sp><p:nvSpPr><p:cNvPr id="30" name="Swoosh"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${at(1, 1, 9, 5)}<a:custGeom/></p:spPr></p:sp>`;
    const master = (await zip.file("ppt/slideMasters/slideMaster1.xml")!.async("string")).replace(/<p:sldLayoutIdLst>.*<\/p:sldLayoutIdLst>/, '<p:sldLayoutIdLst><p:sldLayoutId id="2147483701" r:id="rId1"/></p:sldLayoutIdLst>').replace("</p:spTree>", `${shape}</p:spTree>`);
    await addParts(zip, "slideMasters", [["slideMaster2", master.replace(HEAD, "")]]);
    await addParts(zip, "slideLayouts", [["slideLayout9", `<p:sldLayout ${NS} type="obj"><p:cSld name="Busy">${tree(box(2, "title") + box(3, "obj", "", "1"))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`]]);
    zip.file("ppt/slideLayouts/_rels/slideLayout9.xml.rels", rels([["rId1", "slideMaster", "../slideMasters/slideMaster2.xml"]]));
    zip.file("ppt/slideMasters/_rels/slideMaster2.xml.rels", rels([["rId1", "slideLayout", "../slideLayouts/slideLayout9.xml"], ["rId3", "theme", "../theme/theme2.xml"], ["rId4", "image", "../media/image1.png"]]));
    zip.file("ppt/theme/theme2.xml", (await zip.file("ppt/theme/theme1.xml")!.async("string")).replace("Georgia", "Impact"));
    await edit(zip, "[Content_Types].xml", "</Types>", '<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/></Types>');
    await edit(zip, "ppt/presentation.xml", "<p:sldMasterIdLst>", '<p:sldMasterIdLst><p:sldMasterId id="2147483700" r:id="rId9"/>');
    await edit(zip, "ppt/_rels/presentation.xml.rels", '<Relationship Id="rId1"', `<Relationship Id="rId9" Type="${REL}/slideMaster" Target="slideMasters/slideMaster2.xml"/><Relationship Id="rId1"`);
  }
  zip.file("ppt/media/image1.png", Buffer.from(PNG, "base64"));
  for (const [name, text] of Object.entries(extraParts)) zip.file(name, text);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function edit(zip: JSZip, name: string, from: string, to: string) {
  zip.file(name, (await zip.file(name)!.async("string")).replace(from, () => to));
}
async function addParts(zip: JSZip, folder: "slideLayouts" | "slideMasters", parts: [string, string][]) {
  for (const [name, xml] of parts) {
    zip.file(`ppt/${folder}/${name}.xml`, HEAD + xml);
    if (folder === "slideLayouts") zip.file(`ppt/${folder}/_rels/${name}.xml.rels`, rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]]));
    await edit(zip, "[Content_Types].xml", "</Types>", `<Override PartName="/ppt/${folder}/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.${folder.slice(0, -1)}+xml"/></Types>`);
  }
}
