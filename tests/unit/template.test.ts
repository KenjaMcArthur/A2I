import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildPptx } from "@/modules/presentation/build-pptx";
import { contrast } from "@/modules/presentation/colour-maths";
import { readPptx } from "@/modules/presentation/read-pptx";
import { readTemplate } from "@/modules/presentation/read-template";
import { templateLook } from "@/modules/presentation/template-look";
import { SAMPLE_INFO, SAMPLE_SLIDES } from "../support/sample-slides";
import { sampleTemplate, SECRET } from "../support/sample-template";

/** Reading an uploaded PowerPoint template, and putting A2IK's slides inside it (decision D-37). */
async function exportInto(file: Buffer) {
  const reading = await readTemplate(file);
  const look = templateLook("Northbridge", reading, null);
  const deck = await buildPptx(SAMPLE_SLIDES, SAMPLE_INFO, { style: { look, template: { file, scale: reading.scale } } });
  return { deck, zip: await JSZip.loadAsync(deck) };
}

describe("reading a template", () => {
  it("takes the colours, fonts, layouts, logo and band, and skips the title page", async () => {
    const r = await readTemplate(await sampleTemplate());
    expect(r.whyNotFull).toBeNull();
    expect(r.fonts).toEqual({ heading: "Georgia", body: "Verdana" });
    expect(r.colours).toMatchObject({ page: "FFFFFF", ink: "1B2A26", accent: "0B5D4B", accent2: "E07A3F" });
    expect(r.layouts.map((l) => l.name)).toEqual(["Title Only"]);
    const [layout] = r.layouts;
    expect(layout.frame.title).toMatchObject({ size: 32, colour: "0B5D4B", align: "left", valign: "middle" });
    expect(layout.art.map((a) => a.kind)).toEqual(["rect", "picture", "rect"]); // background, logo, band
    expect(r.pictures).toEqual([{ part: "ppt/media/image1.png", type: "image/png" }]);
    expect(layout.frame.content.y).toBeGreaterThan(1.3);
    expect(layout.frame.panel).toBeUndefined();
    expect(JSON.stringify(r)).not.toContain(SECRET);
  });

  it("follows a dark template's colour map and keeps every word readable", async () => {
    const { colours } = await readTemplate(await sampleTemplate({ dark: true }));
    expect(colours.page).toBe("1B2A26");
    for (const text of [colours.ink, colours.muted, colours.warning, colours.critical, colours.good]) expect(contrast(text, colours.page)).toBeGreaterThanOrEqual(4.5);
  });

  it("puts a plain block behind the words when the design has a shape there", async () => {
    const shape = '<p:sp><p:nvSpPr><p:cNvPr id="30" name="Swoosh"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="2743200"/><a:ext cx="5486400" cy="1828800"/></a:xfrm><a:custGeom/></p:spPr></p:sp>';
    const [layout] = (await readTemplate(await sampleTemplate({ masterShapes: shape }))).layouts;
    expect(layout.notShown).toBe(1);
    expect(layout.frame.panel).toBeDefined();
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
    expect(templateLook("x", r, null).layoutPart).toBeUndefined();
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

describe("slides inside a template", () => {
  it("keeps every word and figure, the chart and the notes, on the template's own layout", async () => {
    const { deck, zip } = await exportInto(await sampleTemplate());
    const plain = await readPptx(await buildPptx(SAMPLE_SLIDES, SAMPLE_INFO));
    const placed = await readPptx(deck);
    const words = (d: typeof plain) => d.slides.map((s) => ({ number: s.number, texts: s.texts.map((t) => t.text).sort() }));
    expect(words(placed)).toEqual(words(plain));
    expect(placed.ref).toBe(SAMPLE_INFO.ref);
    expect(placed.slides[1].texts.find((t) => t.where === "Title")!.text).toBe(SAMPLE_SLIDES[1].title);
    expect(Object.keys(zip.files).filter((n) => /charts\/chart\d+\.xml$/.test(n))).toHaveLength(1);
    expect(Object.keys(zip.files).filter((n) => /notesSlides\/notesSlide\d+\.xml$/.test(n))).toHaveLength(SAMPLE_SLIDES.length);
    expect(await zip.file("ppt/slides/_rels/slide1.xml.rels")!.async("string")).toContain("../slideLayouts/slideLayout2.xml");
    expect(await zip.file("ppt/slides/slide1.xml")!.async("string")).toContain('type="title"');
  });

  it("leaves the template's own slides behind", async () => {
    const { zip } = await exportInto(await sampleTemplate());
    for (const name of Object.keys(zip.files)) expect(await zip.file(name)?.async("string") ?? "", name).not.toContain(SECRET);
  });

  it("is a sound file: every link leads somewhere, every part is listed, nothing refers to what was left out", async () => {
    const { zip } = await exportInto(await sampleTemplate({ size: [10, 5.625] }));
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
    expect(presentation.match(/<p:sldId /g)).toHaveLength(SAMPLE_SLIDES.length);
    expect(presentation.indexOf("sldMasterIdLst")).toBeLessThan(presentation.indexOf("notesMasterIdLst"));
    expect(presentation.indexOf("notesMasterIdLst")).toBeLessThan(presentation.indexOf("sldIdLst"));
    expect(index).toContain("presentationml.presentation.main+xml"); // a .potx becomes an ordinary presentation
    expect(index).not.toContain("template.main");
  });
});
