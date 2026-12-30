import type { SlideContent, SlideValue } from "@/modules/presentation/deck-data";

/** One slide of each layout, with approved and draft values, for the tests that draw decks. */
const value = (fieldKey: string, label: string, period: string | null, number: number | null, display: string): SlideValue => ({
  fieldKey, label, period, number, display, approved: number !== null, sources: number === null ? [] : ["Financial pack, P&L!A10:D10"],
});
const base = { isDraft: false, values: [], periods: [] };

export const SAMPLE_SLIDES: SlideContent[] = [
  { ...base, number: 2, key: "company", layout: "facts", title: "Company overview", isDraft: true, values: [value("customers", "Number of customers", null, 480, "480"), value("founded", "Year founded", null, null, "Draft: data pending"), ...Array.from({ length: 8 }, (_, i) => value(`f${i}`, `Field ${i + 1}`, null, i, `Value ${i + 1}`))] },
  {
    ...base, number: 5, key: "financial", layout: "periods", title: "Revenue grew 11.1% to £5.2m, with an EBITDA margin of 18.0%", periods: ["FY2024", "FY2025"], chart: { fields: ["revenue", "ebitda"] },
    values: [value("revenue", "Revenue", "FY2024", 4_680_000, "£4,680,000"), value("revenue", "Revenue", "FY2025", 5_200_000, "£5,200,000"), value("ebitda", "Reported EBITDA", "FY2024", 748_800, "£748,800"), value("ebitda", "Reported EBITDA", "FY2025", 936_000, "£936,000")],
  },
  { ...base, number: 6, key: "commercial", layout: "tiles", title: "Commercial performance", values: ["Recurring revenue share", "ARR", "Gross revenue retention", "Net revenue retention", "Customer churn", "Top 5 customers"].map((l, i) => value(`t${i}`, l, "FY2025", 70 + i, `${70 + i}.0%`)) },
  {
    ...base, number: 9, key: "risks", layout: "table", title: "Two of sixteen risks need attention before completion, and both sit with the leadership team",
    table: { columns: ["Score", "Risk", "Workstream"], widths: [1.8, 7, 3.5], compact: true, footnote: "Score = likelihood x highest impact.", rows: Array.from({ length: 16 }, (_, i) => ({ cells: [`High ${25 - i}`, `Risk number ${i + 1} in plain words`, "Leadership"], approved: i !== 3, tone: i < 4 ? ("critical" as const) : undefined })) },
  },
  {
    ...base, number: 16, key: "roadmap", layout: "gantt", title: "100-day roadmap",
    gantt: { fromDay: -30, toDay: 100, hidden: 2, phases: [{ label: "Pre-close", from: -30, to: -1 }, { label: "Days 1 to 30: stabilise", from: 0, to: 30 }, { label: "Days 31 to 100", from: 31, to: 100 }], rows: Array.from({ length: 16 }, (_, i) => ({ ref: `A-0${i}`, title: `Activity ${i + 1}`, workstream: "WS01", startDay: i * 5 - 20, endDay: i * 5, priority: ["CRITICAL", "HIGH", "NORMAL"][i % 3] })) },
  },
];
export const SAMPLE_INFO = { codeName: "Project Atlas", generatedAt: new Date("2027-01-04T10:00:00Z"), generatedBy: "Alex Morgan", versionLabel: "Approved version 1", ref: "A2IK-0123ABCD" };
