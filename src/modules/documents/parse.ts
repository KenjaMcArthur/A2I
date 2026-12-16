import { extractText, getDocumentProxy } from "unpdf";

/** Split a PDF into page texts. Page 1 is index 0 in the returned array. */
export async function parsePdfPages(data: Uint8Array): Promise<string[]> {
  const pdf = await getDocumentProxy(new Uint8Array(data)); // copy: the parser takes ownership of the buffer
  const { text } = await extractText(pdf, { mergePages: false });
  return text;
}

/** A real PDF starts with the bytes "%PDF-". Checked as well as the file name, which can be faked. */
export function looksLikePdf(data: Uint8Array): boolean {
  return data.length > 5 && String.fromCharCode(...data.slice(0, 5)) === "%PDF-";
}
