import path from "node:path";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import JSZip from "jszip";
import { StudioError } from "./studio-error";

/**
 * Opens a PowerPoint file as what it really is: a zip of small XML files that point at each other through
 * ".rels" (relationship) files. Used to read an uploaded template and to put slides into it. The file is untrusted:
 * its size is limited as it unpacks, nothing in it is ever run, and XML with its own definitions is refused.
 */
export const MAX_TEMPLATE_BYTES = 20 * 1024 * 1024;
const MAX_UNZIPPED = 120 * 1024 * 1024;
const NOT_POWERPOINT = "This isn't a PowerPoint file A2IK can read. Save it as .pptx or .potx, without a password, and try again.";

export type Rel = { id: string; type: string; target: string; external: boolean };

/** Every element with this name (without its prefix) directly inside `node`. */
export function children(node: Element | null | undefined, name?: string): Element[] {
  if (!node) return [];
  return Array.from(node.childNodes).filter((n): n is Element => n.nodeType === 1 && (!name || (n as Element).localName === name));
}
/** Follow a path of element names, such as child(sp, "spPr", "xfrm", "off"). */
export function child(node: Element | null | undefined, ...names: string[]): Element | null {
  let at: Element | null = node ?? null;
  for (const name of names) at = children(at, name)[0] ?? null;
  return at;
}

/** An attribute's value, or null when it is missing or empty. */
export const attr = (node: Element | null | undefined, name: string): string | null => node?.getAttribute(name) || null;

export class PptxPackage {
  private left = MAX_UNZIPPED;
  private read = new Map<string, Buffer>();
  private constructor(private zip: JSZip) {}

  static async open(data: Uint8Array): Promise<PptxPackage> {
    try {
      return new PptxPackage(await JSZip.loadAsync(data));
    } catch {
      throw new StudioError(NOT_POWERPOINT);
    }
  }

  has = (name: string) => this.zip.file(name) !== null;
  names = () => Object.keys(this.zip.files).filter((n) => !this.zip.files[n].dir);

  /** Unpack one part, stopping as soon as the shared limit is passed (a small zip can unpack to gigabytes). */
  async bytes(name: string): Promise<Buffer> {
    const done = this.read.get(name);
    if (done) return done;
    const entry = this.zip.file(name);
    if (!entry) throw new StudioError(NOT_POWERPOINT);
    const data = await new Promise<Buffer>((resolve, reject) => {
      const parts: Buffer[] = [];
      const stream = entry.nodeStream();
      stream.on("data", (part: Buffer) => {
        this.left -= part.length;
        if (this.left < 0) {
          stream.pause();
          reject(new StudioError("This PowerPoint file is too large once unpacked."));
        } else parts.push(part);
      });
      stream.on("error", () => reject(new StudioError("This PowerPoint file is damaged and can't be read.")));
      stream.on("end", () => resolve(Buffer.concat(parts)));
    });
    this.read.set(name, data);
    return data;
  }

  async xml(name: string): Promise<Document> {
    return parseXml((await this.bytes(name)).toString("utf8"));
  }

  /** What a part points at, with each target as a full path inside the zip. */
  async rels(name: string): Promise<Rel[]> {
    const file = relsName(name);
    if (!this.has(file)) return [];
    return children((await this.xml(file)).documentElement, "Relationship").map((r) => {
      const external = r.getAttribute("TargetMode") === "External";
      const target = attr(r, "Target") ?? "";
      return {
        id: attr(r, "Id") ?? "",
        type: (attr(r, "Type") ?? "").split("/").at(-1)!,
        target: external ? target : target.startsWith("/") ? target.slice(1) : path.posix.join(path.posix.dirname(name), target),
        external,
      };
    });
  }
}

export const relsName = (part: string) => path.posix.join(path.posix.dirname(part), "_rels", `${path.posix.basename(part)}.rels`);

export function parseXml(text: string): Document {
  // PowerPoint never writes definitions of its own; a file that has them may be trying to misuse the reader.
  if (/<!(DOCTYPE|ENTITY)/i.test(text)) throw new StudioError(NOT_POWERPOINT);
  const fail = () => {
    throw new StudioError("This PowerPoint file is damaged and can't be read.");
  };
  const doc = new DOMParser({ errorHandler: { warning: () => {}, error: fail, fatalError: fail } }).parseFromString(text.replace(/^\uFEFF/, ""), "text/xml");
  if (!doc?.documentElement) fail();
  return doc;
}
export const writeXml = (doc: Document) => new XMLSerializer().serializeToString(doc);
