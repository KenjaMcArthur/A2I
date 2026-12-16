import mammoth from "mammoth";

/**
 * Reading Word documents (.docx) with mammoth (BSD licence). The document is split into sections at
 * each heading, so evidence can point at "Section 2: Information security". Formatting is dropped;
 * only the words are kept, which is what quote verification needs.
 */
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function looksLikeDocx(data: Uint8Array, fileName: string): boolean {
  return data.length > 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04 && /\.docx$/i.test(fileName);
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const toText = (html: string) =>
  html
    .replace(/<\/(p|li|h\d|tr)>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m])
    .replace(/\n{2,}/g, "\n")
    .trim();

/** Sections of the document: the text before the first heading, then one per heading. */
export async function parseWordSections(data: Uint8Array): Promise<{ locator: string; text: string }[]> {
  const { value: html } = await mammoth.convertToHtml({ buffer: Buffer.from(data) });
  const parts = html.split(/(?=<h[1-3][^>]*>)/);
  const sections: { locator: string; text: string }[] = [];
  for (const part of parts) {
    const heading = part.match(/^<h[1-3][^>]*>(.*?)<\/h[1-3]>/);
    const text = toText(part);
    if (!text) continue;
    const title = heading ? toText(heading[1]) : "Opening text";
    sections.push({ locator: `Section ${sections.length + 1}: ${title}`, text });
  }
  return sections;
}
