import { crc32, deflateSync } from "node:zlib";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildPptx } from "@/modules/presentation/build-pptx";
import { compareDecks } from "@/modules/presentation/compare-decks";
import { blendLight, contrast } from "@/modules/presentation/colour-maths";
import { pngTone } from "@/modules/presentation/png-tones";
import { readPptx } from "@/modules/presentation/read-pptx";
import { readTemplate } from "@/modules/presentation/read-template";
import { matchLayouts, templateLook } from "@/modules/presentation/template-look";
import { SAMPLE_INFO, SAMPLE_SLIDES } from "../support/sample-slides";
import { sampleTemplate, SECRET } from "../support/sample-template";

/** Reading an uploaded PowerPoint template, and putting A2IK's slides inside it (decision D-37). */
async function exportInto(file: Buffer) {
  const reading = await readTemplate(file);
  const look = templateLook("Northbridge", reading);
  const deck = await buildPptx(SAMPLE_SLIDES, SAMPLE_INFO, { style: { look, template: { file, scale: reading.scale } } });
  return { deck, zip: await JSZip.loadAsync(deck) };
}

describe("reading a template", () => {
  it("takes the colours, fonts, layouts, logo and band", async () => {
    const r = await readTemplate(await sampleTemplate());
    expect(r.whyNotFull).toBeNull();
    expect(r.fonts).toEqual({ heading: "Georgia", body: "Verdana" });
    expect(r.colours).toMatchObject({ page: "FFFFFF", ink: "1B2A26", accent: "0B5D4B", accent2: "E07A3F" });
    expect(r.layouts.map((l) => l.name)).toEqual(["Title Slide", "Title Only"]);
    const layout = r.layouts[1];
    expect(layout.colours).toMatchObject({ page: "FFFFFF", ink: "1B2A26", accent: "0B5D4B", accent2: "E07A3F" });
    expect(layout.frame.title).toMatchObject({ size: 32, colour: "0B5D4B", align: "left", valign: "middle" });
    expect(layout.art.map((a) => a.kind)).toEqual(["rect", "picture", "rect"]); // background, logo, band
    expect(r.pictures).toEqual([{ part: "ppt/media/image1.png", type: "image/png" }]);
    expect(layout.frame.content.y).toBeGreaterThan(1.3);
    expect(layout.frame.panel).toBeUndefined();
    expect(JSON.stringify(r)).not.toContain(SECRET);
  });

  it("follows a dark template's colour map and keeps every word readable", async () => {
    const { colours, table } = (await readTemplate(await sampleTemplate({ dark: true, complete: true }))).layouts.find((l) => l.name === "Title and Content")!;
    expect(colours.page).toBe("1B2A26");
    for (const text of [colours.ink, colours.muted, colours.warning, colours.critical, colours.good]) expect(contrast(text, colours.page)).toBeGreaterThanOrEqual(4.5);
    for (const text of Object.values(table.colours)) for (const row of [table.fill!, table.band!]) expect(contrast(text, row)).toBeGreaterThanOrEqual(4.5);
  });

  it("puts a plain block behind the words when the design has a shape there", async () => {
    const shape = '<p:sp><p:nvSpPr><p:cNvPr id="30" name="Swoosh"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="2743200"/><a:ext cx="5486400" cy="1828800"/></a:xfrm><a:custGeom/></p:spPr></p:sp>';
    const layout = (await readTemplate(await sampleTemplate({ masterShapes: shape }))).layouts[1];
    expect(layout.notShown).toBe(1);
    expect(layout.frame.panel).toBeDefined();
  });

  /** The complete template with some of its text exchanged. */
  const changed = async (part: string, from: string | RegExp, to: string, options: Parameters<typeof sampleTemplate>[0] = {}) => {
    const zip = await JSZip.loadAsync(await sampleTemplate({ complete: true, ...options }));
    const before = await zip.file(part)!.async("string");
    const after = before.replace(from, () => to);
    expect(after).not.toBe(before);
    zip.file(part, after);
    return readTemplate(await zip.generateAsync({ type: "nodebuffer" }));
  };
  const byName = (r: Awaited<ReturnType<typeof readTemplate>>, name: string) => r.layouts.find((l) => l.name === name)!;
  const MASTER = "ppt/slideMasters/slideMaster1.xml";
  const at = (x: number, y: number, w: number, h: number, more = "") => `<a:xfrm><a:off x="${Math.round(x * 914400)}" y="${Math.round(y * 914400)}"/><a:ext cx="${Math.round(w * 914400)}" cy="${Math.round(h * 914400)}"/>${more}</a:xfrm>`;

  it("needs no plain block on a shaded or two-tone background that the text can be read on", async () => {
    const twoTone = '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:blipFill><a:blip><a:duotone><a:schemeClr val="phClr"><a:shade val="80000"/></a:schemeClr><a:schemeClr val="phClr"><a:lumMod val="120000"/></a:schemeClr></a:duotone></a:blip></a:blipFill></a:bgFillStyleLst>';
    const zip = await JSZip.loadAsync(await sampleTemplate({ complete: true, dark: true }));
    const swap = async (part: string, from: string | RegExp, to: string) => zip.file(part, (await zip.file(part)!.async("string")).replace(from, () => to));
    await swap("ppt/theme/theme1.xml", /<a:bgFillStyleLst>.*<\/a:bgFillStyleLst>/, twoTone);
    await swap(MASTER, 'idx="1001"', 'idx="1002"');
    const layout = byName(await readTemplate(await zip.generateAsync({ type: "nodebuffer" })), "Title and Content");
    expect(layout.frame.panel).toBeUndefined();
    expect(layout.colours.page).not.toBe("1B2A26");
    expect(contrast(layout.colours.ink, layout.colours.page)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps tiles and headings in the hue of a dark page instead of turning them grey", async () => {
    const zip = await JSZip.loadAsync(await sampleTemplate({ complete: true, dark: true }));
    const swap = async (part: string, from: string | RegExp, to: string) => zip.file(part, (await zip.file(part)!.async("string")).replace(from, () => to));
    await swap("ppt/theme/theme1.xml", /<a:dk1>.*<\/a:dk1>/, '<a:dk1><a:srgbClr val="000000"/></a:dk1>');
    await swap("ppt/theme/theme1.xml", /<a:dk2>.*<\/a:dk2>/, '<a:dk2><a:srgbClr val="1E5155"/></a:dk2>');
    await swap("ppt/theme/theme1.xml", /<a:accent1>.*<\/a:accent1>/, '<a:accent1><a:srgbClr val="B01513"/></a:accent1>');
    await swap(MASTER, /<p:bg>.*<\/p:bg>/, '<p:bg><p:bgPr><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="113134"/></a:gs><a:gs pos="100000"><a:srgbClr val="45767A"/></a:gs></a:gsLst></a:gradFill></p:bgPr></p:bg>');
    const { colours, links, frame } = byName(await readTemplate(await zip.generateAsync({ type: "nodebuffer" })), "Title Only");
    expect(frame.panel).toBeUndefined();
    for (const area of [colours.surface, colours.tint]) {
      expect(links[area]).toMatchObject({ name: "bg2" });
      expect(contrast(colours.ink, area)).toBeGreaterThanOrEqual(4.5);
    }
    expect(links[colours.bars[0]]).toMatchObject({ name: "accent1" });
  });

  it("puts a plain block on a background that runs from light to dark, in the background's own colour", async () => {
    const shades = '<p:bg><p:bgPr><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="F2E9DA"/></a:gs><a:gs pos="100000"><a:srgbClr val="203040"/></a:gs></a:gsLst></a:gradFill></p:bgPr></p:bg>';
    const layout = byName(await changed(MASTER, /<p:bg>.*<\/p:bg>/, shades), "Title and Content");
    expect(layout.frame.panel).toBeDefined();
    expect(layout.colours.page).toBe("F2E9DA");
  });

  it("ignores shapes that are nearly see-through, also inside a group, but not solid ones", async () => {
    const group = (alpha: number) => `<p:grpSp><p:nvGrpSpPr/><p:grpSpPr>${at(1, 2, 8, 4, `<a:chOff x="0" y="0"/><a:chExt cx="${4 * 914400}" cy="${2 * 914400}"/>`)}</p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="30" name="Dot"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${at(1, 0.5, 1, 1)}<a:prstGeom prst="ellipse"/><a:solidFill><a:srgbClr val="0B5D4B"><a:alpha val="${alpha}"/></a:srgbClr></a:solidFill></p:spPr></p:sp></p:grpSp>`;
    const [faint, solid] = await Promise.all([5000, 100000].map(async (alpha) => byName(await readTemplate(await sampleTemplate({ complete: true, masterShapes: group(alpha) })), "Title and Content")));
    expect(faint.frame.panel).toBeUndefined();
    expect(solid.frame.panel).toBeDefined();
    const dot = solid.art.find((a) => a.kind === "ellipse")!;
    for (const [side, inches] of Object.entries({ x: 3, y: 3, w: 2, h: 2 })) expect(dot.box[side as "x"]).toBeCloseTo(inches, 2);
  });

  it("tells a nearly see-through picture from a solid one", async () => {
    const chunk = (name: string, data: Buffer) => Buffer.concat([u32(data.length), Buffer.from(name), data, u32(crc32(Buffer.concat([Buffer.from(name), data])))]);
    const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
    // Two by five pixels; each row is stored in another of the five ways the PNG standard allows, for the same colour.
    const png = (alpha: number) => {
      const p = [80, 186, 193, alpha];
      const minus = (a: number[], b: number[]) => a.map((v, i) => (v - b[i] + 256) % 256);
      const none = [0, 0, 0, 0];
      const half = p.map((v) => v >> 1);
      const rows = [[0, ...p, ...p], [1, ...p, ...none], [2, ...none, ...none], [3, ...minus(p, half), ...none], [4, ...none, ...none]];
      return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", Buffer.concat([u32(2), u32(5), Buffer.from([8, 6, 0, 0, 0])])), chunk("IDAT", deflateSync(Buffer.from(rows.flat()))), chunk("IEND", Buffer.alloc(0))]);
    };
    expect(pngTone(png(26))).toEqual({ hex: "50BAC1", alpha: 26 / 255 });
    expect(pngTone(png(26).subarray(0, 60))).toBeNull(); // damaged
    // The kind with a list of colours, also when interlaced: PowerPoint's own designs use it.
    const listed = (alphas: number[]) => Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", Buffer.concat([u32(2), u32(5), Buffer.from([8, 3, 0, 0, 1])])), chunk("PLTE", Buffer.from([0, 0, 0, 80, 186, 193, 80, 186, 193])), chunk("tRNS", Buffer.from(alphas))]);
    expect(pngTone(listed([0, 12, 36]))).toEqual({ hex: "50BAC1", alpha: 36 / 255 });
    expect(pngTone(listed([0, 12]))!.alpha).toBe(1); // no alpha given for the last colour, so it is solid
    const picture = `<p:pic><p:nvPicPr><p:cNvPr id="30" name="Glow"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId9"/></p:blipFill><p:spPr>${at(0, 3, 4.4, 4)}<a:prstGeom prst="rect"/></p:spPr></p:pic>`;
    const panel = async (alpha: number) => {
      const zip = await JSZip.loadAsync(await sampleTemplate({ complete: true, masterShapes: picture, masterRel: ["rId9", "image", "../media/image9.png"] }));
      zip.file("ppt/media/image9.png", png(alpha));
      return byName(await readTemplate(await zip.generateAsync({ type: "nodebuffer" })), "Title and Content").frame.panel;
    };
    expect(await panel(26)).toBeUndefined();
    expect(await panel(255)).toBeDefined();
  });

  it("stops the words above a strip across the bottom", async () => {
    const strip = `<p:sp><p:nvSpPr><p:cNvPr id="30" name="Strip"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${at(0, 6.4, 13.333, 0.8)}<a:prstGeom prst="rect"/><a:solidFill><a:schemeClr val="accent2"/></a:solidFill></p:spPr></p:sp>`;
    const { frame } = byName(await readTemplate(await sampleTemplate({ complete: true, masterShapes: strip })), "Title and Content");
    expect(frame.panel).toBeUndefined();
    expect(frame.footnote.y + frame.footnote.h).toBeLessThanOrEqual(6.4);
  });

  it("uses a slide number at the top, and leaves a sideways footer alone", async () => {
    const number = await changed("ppt/slideLayouts/slideLayout3.xml", at(11.6, 6.7, 1, 0.4), at(12.2, 0.8, 1, 0.4));
    expect(byName(number, "Title and Content").frame.ownNumber!.y).toBeCloseTo(0.85, 2);
    const footer = await changed("ppt/slideLayouts/slideLayout3.xml", at(4, 6.7, 5, 0.4), at(4, 6.7, 5, 0.4).replace("<a:xfrm>", '<a:xfrm rot="5400000">'));
    expect(byName(footer, "Title and Content").slots.footer).toBeUndefined();
  });

  it("keeps the template's own chart colours, and moves only one that would vanish to a step of the theme", async () => {
    const { colours, links } = byName(await changed("ppt/theme/theme1.xml", '<a:accent1><a:srgbClr val="0B5D4B"/>', '<a:accent1><a:srgbClr val="F4F0C0"/>'), "Two Content");
    expect(colours.bars[1]).toBe("E07A3F"); // paler than A2IK would choose, but the template's
    expect(contrast(colours.bars[0], "FFFFFF")).toBeGreaterThanOrEqual(1.5);
    expect(links[colours.bars[0]]).toMatchObject({ name: "accent1" });
  });

  it.each([
    ["4:3 slides", { size: [10, 7.5] as [number, number] }, "widescreen"],
    ["a picture loaded from the web", { masterRel: ["rId9", "image", "https://example.com/track.png", true] as [string, string, string, boolean] }, "loads files from elsewhere"],
    ["a file link on this PC", { masterRel: ["rId9", "hyperlink", "file:///C:/secret.txt", true] as [string, string, string, boolean] }, "loads files from elsewhere"],
    ["an embedded object", { masterRel: ["rId9", "oleObject", "../embeddings/x.xlsx"] as [string, string, string] }, "embedded objects"],
    ["a missing part", { masterRel: ["rId9", "image", "../media/none.png"] as [string, string, string] }, "part of its design is missing"],
  ])("uses only the colours and fonts of a template with %s", async (_, options, why) => {
    const r = await readTemplate(await sampleTemplate(options));
    expect(r.whyNotFull).toContain(why);
    expect(r.layouts).toEqual([]);
    expect(templateLook("x", r).layout).toBeUndefined();
    expect(r.colours.accent).toBe("0B5D4B");
  });

  it("refuses macros, files that aren't PowerPoint, and XML with its own definitions", async () => {
    await expect(readTemplate(await sampleTemplate({ extraParts: { "ppt/vbaProject.bin": "x" } }))).rejects.toThrow("macros");
    await expect(readTemplate(Buffer.from("not a zip"))).rejects.toThrow("isn't a PowerPoint file");
    await expect(readTemplate(await sampleTemplate({ layout: '<!DOCTYPE x [<!ENTITY a "b">]><p:sldLayout/>' }))).rejects.toThrow("isn't a PowerPoint file");
    await expect(readTemplate(await sampleTemplate({ layout: "<p:sldLayout" }))).rejects.toThrow("damaged");
  });

  it("stops unpacking a file that grows too large", async () => {
    const zip = await JSZip.loadAsync(await sampleTemplate());
    zip.file("ppt/slideLayouts/slideLayout2.xml", Buffer.alloc(130 * 1024 * 1024, 32));
    const bomb = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    expect(bomb.length).toBeLessThan(1024 * 1024);
    await expect(readTemplate(bomb)).rejects.toThrow("too large once unpacked");
  });
});

it("lightens colours as PowerPoint does", () => {
  // The rows of PowerPoint's usual table in the standard Office blue.
  expect([0.4, 0.2].map((share) => blendLight("FFFFFF", "4472C4", share))).toEqual(["CFD5EA", "E9EBF5"]);
});

describe("matching slides to layouts", () => {
  const matched = async (options: Parameters<typeof sampleTemplate>[0]) => Object.fromEntries(Object.entries(matchLayouts((await readTemplate(await sampleTemplate(options))).layouts)).map(([use, l]) => [use, l.name]));

  it("gives each kind of slide the layout made for it", async () => {
    expect(await matched({ complete: true })).toEqual({ cover: "Title Slide", content: "Title and Content", two: "Two Content", plain: "Title Only" });
  });

  it("uses the next best layout when one is missing, and leaves out the cover when there is no title page", async () => {
    expect(await matched({})).toEqual({ cover: "Title Slide", content: "Title Only", two: "Title Only", plain: "Title Only" });
    const { layouts } = await readTemplate(await sampleTemplate());
    expect(matchLayouts(layouts.filter((l) => l.fits.cover === undefined)).cover).toBeUndefined();
  });

  it("reads every design in the file and prefers one with clear space, not simply the first", async () => {
    const r = await readTemplate(await sampleTemplate({ complete: true, busyFirst: true }));
    expect(r.layouts[0]).toMatchObject({ name: "Busy", master: 0, fonts: { heading: "Impact" } });
    expect(matchLayouts(r.layouts).content).toMatchObject({ name: "Title and Content", master: 1, fonts: { heading: "Georgia" } });
  });
});

describe("slides inside a template", () => {
  it("fills the template's own boxes: title, table, chart, footer and slide number", async () => {
    const { zip } = await exportInto(await sampleTemplate({ complete: true }));
    const slide = (n: number) => zip.file(`ppt/slides/slide${n}.xml`)!.async("string");
    const layoutOf = async (n: number) => (await zip.file(`ppt/slides/_rels/slide${n}.xml.rels`)!.async("string")).match(/slideLayout(\d+)\.xml/)![1];
    expect(await Promise.all([1, 2, 3, 4, 5, 6].map(layoutOf))).toEqual(["1", "3", "4", "2", "3", "2"]); // cover, facts, figures, tiles, table, roadmap
    const cover = await slide(1);
    expect(cover).toContain('type="ctrTitle"');
    expect(cover).toContain("Project Atlas");
    const figures = await slide(3);
    const boxes = [...figures.matchAll(/<p:graphicFrame>[\s\S]*?<p:ph idx="(\d)"\/>[\s\S]*?<\/p:graphicFrame>/g)].map((m) => [m[1], m[0].includes("<a:tbl>") ? "table" : "chart"]);
    expect(boxes).toEqual([["1", "table"], ["2", "chart"]]);
    expect(figures).toMatch(/<p:ph type="ftr" idx="11"\/>/);
    expect(figures).toMatch(/<p:ph type="sldNum" idx="12"\/>[\s\S]*?<a:t>5<\/a:t>/); // A2IK's own number, although it is the third page
    expect(figures).not.toContain("a2ik-shape");
    const ids = [...figures.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("follows the template's colours, font and table style, and fixes only the colours that carry meaning", async () => {
    const { zip } = await exportInto(await sampleTemplate({ complete: true }));
    const chart = await zip.file(/ppt\/charts\/chart\d+\.xml$/)[0].async("string");
    expect(chart).toContain('<a:schemeClr val="accent1"/>');
    const table = await zip.file("ppt/slides/slide5.xml")!.async("string");
    expect(table).toContain('<a:tblPr firstRow="1" bandRow="1"><a:tableStyleId>{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}</a:tableStyleId>');
    expect(await zip.file("ppt/tableStyles.xml")!.async("string")).toContain('styleName="Medium Style 2 - Accent 1"');
    const all = await Promise.all(Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async("string")));
    const { layouts } = await readTemplate(await sampleTemplate({ complete: true }));
    const meaning = new Set(layouts.flatMap(({ colours: c, table: { colours: t } }) => [c.good, c.warning, c.critical, c.criticalBar, c.info, c.warningSolid, c.warningInk, t.good, t.warning, t.critical]));
    for (const xml of [...all, table]) {
      for (const [, hex] of xml.matchAll(/srgbClr val="(\w{6})"/g)) expect(meaning, hex).toContain(hex);
      for (const [, font] of xml.matchAll(/typeface="([^"]*)"/g)) expect(font).toMatch(/^\+mn-/);
    }
  });

  it("uses the template's own table style when it describes one", async () => {
    const id = "{11111111-2222-3333-4444-555555555555}";
    const zip = await JSZip.loadAsync(await sampleTemplate({ complete: true }));
    zip.file("ppt/tableStyles.xml", `<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="${id}"><a:tblStyle styleId="${id}" styleName="Own"><a:firstRow><a:tcTxStyle><a:schemeClr val="lt1"/></a:tcTxStyle><a:tcStyle><a:fill><a:solidFill><a:schemeClr val="dk2"/></a:solidFill></a:fill></a:tcStyle></a:firstRow></a:tblStyle></a:tblStyleLst>`);
    const rels = "ppt/_rels/presentation.xml.rels";
    zip.file(rels, (await zip.file(rels)!.async("string")).replace("</Relationships>", '<Relationship Id="rId20" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/></Relationships>'));
    const file = await zip.generateAsync({ type: "nodebuffer" });
    expect(matchLayouts((await readTemplate(file)).layouts).content!.table).toMatchObject({ id, heading: { fill: "0B5D4B", ink: "FFFFFF" }, fill: null, band: null });
    const out = (await exportInto(file)).zip;
    expect(await out.file("ppt/slides/slide5.xml")!.async("string")).toContain(`<a:tableStyleId>${id}<`);
    expect(await out.file("ppt/tableStyles.xml")!.async("string")).toContain(id);
  });

  it("can be checked when it comes back: the cover isn't an added slide, and an edited cover is listed", async () => {
    const sent = (await readPptx((await exportInto(await sampleTemplate({ complete: true }))).deck)).slides;
    expect(sent.map((s) => s.number)).toEqual([null, 2, 5, 6, 9, 16]);
    expect(compareDecks(sent, sent)).toEqual({ changes: [], missingSlides: [], addedSlides: 0 });
    const edited = sent.map((s, i) => (i === 0 ? { ...s, texts: s.texts.map((t) => (t.text === "Project Atlas" ? { ...t, text: "Project Zeus" } : t)) } : s));
    expect(compareDecks(sent, edited).changes).toMatchObject([{ slide: 0, sent: "Project Atlas", now: "Project Zeus" }]);
    expect(compareDecks(sent, sent.slice(1)).missingSlides).toEqual([0]);
  });

  it.each([[false], [true]])("keeps every word and figure, the chart and the notes (complete template: %s)", async (complete) => {
    const { deck, zip } = await exportInto(await sampleTemplate({ complete }));
    const plain = await readPptx(await buildPptx(SAMPLE_SLIDES, SAMPLE_INFO));
    const placed = await readPptx(deck);
    const words = (d: typeof plain) => d.slides.map((s) => ({ number: s.number, texts: s.texts.map((t) => t.text).filter((t) => !t.startsWith("Synthetic data") && t !== String(s.number)).sort() }));
    expect(words(placed).slice(1)).toEqual(words(plain)); // the first is the cover
    expect(placed.ref).toBe(SAMPLE_INFO.ref);
    expect(placed.slides[2].texts.find((t) => t.where === "Title")!.text).toBe(SAMPLE_SLIDES[1].title);
    expect(Object.keys(zip.files).filter((n) => /charts\/chart\d+\.xml$/.test(n))).toHaveLength(1);
    expect(Object.keys(zip.files).filter((n) => /notesSlides\/notesSlide\d+\.xml$/.test(n))).toHaveLength(SAMPLE_SLIDES.length + 1);
  });

  it("leaves the template's own slides behind", async () => {
    const { zip } = await exportInto(await sampleTemplate());
    for (const name of Object.keys(zip.files)) expect(await zip.file(name)?.async("string") ?? "", name).not.toContain(SECRET);
  });

  it("is a sound file: every link leads somewhere, every part is listed, nothing refers to what was left out", async () => {
    const { zip } = await exportInto(await sampleTemplate({ size: [10, 5.625], complete: true, busyFirst: true }));
    const names = new Set(Object.keys(zip.files).filter((n) => !zip.files[n].dir));
    const index = await zip.file("[Content_Types].xml")!.async("string");
    for (const name of names) {
      if (name !== "[Content_Types].xml" && !name.endsWith(".rels")) expect(index).toContain(`PartName="/${name}"`);
      if (!name.endsWith(".rels")) continue;
      const folder = name.replace(/_rels\/[^/]+$/, "");
      const xml = await zip.file(name)!.async("string");
      for (const [, target] of xml.matchAll(/Target="([^"]+)"/g)) {
        const parts = `${folder}${target}`.split("/").reduce<string[]>((path, p) => (p === ".." ? path.slice(0, -1) : [...path, p]), []);
        expect(names, `${name} -> ${target}`).toContain(parts.join("/"));
      }
      // Every link used in the part is one its link file defines.
      const part = `${folder}${name.split("/").at(-1)!.replace(/\.rels$/, "")}`;
      if (!names.has(part)) continue;
      const defined = new Set([...xml.matchAll(/ Id="([^"]+)"/g)].map((m) => m[1]));
      for (const [, id] of (await zip.file(part)!.async("string")).matchAll(/ r:(?:id|embed)="([^"]+)"/g)) expect(defined, `${part} uses ${id}`).toContain(id);
    }
    const presentation = await zip.file("ppt/presentation.xml")!.async("string");
    expect(presentation).not.toContain("extLst");
    expect(presentation.match(/<p:sldId /g)).toHaveLength(SAMPLE_SLIDES.length + 1);
    expect(presentation.indexOf("sldMasterIdLst")).toBeLessThan(presentation.indexOf("notesMasterIdLst"));
    expect(presentation.indexOf("notesMasterIdLst")).toBeLessThan(presentation.indexOf("sldIdLst"));
    expect(index).toContain("presentationml.presentation.main+xml"); // a .potx becomes an ordinary presentation
    expect(index).not.toContain("template.main");
  });
});
