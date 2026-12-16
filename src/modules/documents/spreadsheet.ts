import ExcelJS from "exceljs";

/**
 * Reading Excel workbooks (.xlsx). Each non-empty row becomes one chunk, so evidence can point at an exact
 * cell range such as "P&L!A10:D10". The workbook is read in memory; nothing is unzipped to disk.
 */
export type SheetRow = { sheet: string; row: number; values: (string | number | null)[]; locator: string; text: string };

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export { XLSX_MIME };

/** An .xlsx file is a zip archive, which starts with the bytes "PK\x03\x04". */
export function looksLikeXlsx(data: Uint8Array, fileName: string): boolean {
  return data.length > 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04 && /\.xlsx$/i.test(fileName);
}

function columnLetter(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** A cell's value as plain text or a number. Formulas give their saved result; rich text is flattened. */
function plain(value: ExcelJS.CellValue): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("result" in value) return plain(value.result as ExcelJS.CellValue);
    if ("richText" in value) return value.richText.map((r) => r.text).join("");
    if ("text" in value) return String(value.text);
  }
  return null;
}

export async function parseSpreadsheetRows(data: Uint8Array): Promise<SheetRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(data) as unknown as ArrayBuffer);
  const rows: SheetRow[] = [];
  wb.eachSheet((ws) => {
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const values: (string | number | null)[] = [];
      for (let c = 1; c <= row.cellCount; c++) values.push(plain(row.getCell(c).value));
      while (values.length && values.at(-1) === null) values.pop();
      if (values.length === 0) return;
      rows.push({
        sheet: ws.name,
        row: rowNumber,
        values,
        locator: `${ws.name}!A${rowNumber}:${columnLetter(values.length)}${rowNumber}`,
        text: values.map((v) => (v === null ? "" : String(v))).join(" | "),
      });
    });
  });
  return rows;
}
