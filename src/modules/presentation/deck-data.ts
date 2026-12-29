import specsJson from "../../../library/slides/executive-deck.v5.json";
import type { Profile } from "@/modules/knowledge-base/profile";
import { formatNumber } from "@/modules/knowledge-base/values";
import { getField } from "@/modules/profile-fields/catalogue";
import type { GanttContent } from "./integration-slides";

/**
 * Turns the company profile into slide content. Product rule 4: only APPROVED facts are used.
 * Anything missing or not yet approved is shown as "Draft: data pending", never filled in.
 * Everything here is ordinary code with no AI, so the same approved data always gives the same deck.
 */
export const DECK_VERSION: string = specsJson.version;
export const DRAFT = "Draft: data pending";

type SlideSpec = {
  number: number;
  key: string;
  layout: "facts" | "periods" | "tiles";
  fallbackTitle: string;
  titleTemplate: string;
  fields: string[];
  chart?: { type: "bar"; fields: string[] };
};
export const SLIDE_SPECS = specsJson.slides as SlideSpec[];

export type SlideValue = {
  fieldKey: string;
  label: string;
  display: string; // formatted value, or DRAFT
  number: number | null;
  period: string | null;
  approved: boolean;
  sources: string[]; // e.g. "Information Memorandum, Page 4" or "Financial pack, P&L!A10:D10"
  calculation?: string; // formula for calculated figures
};

/** A row of an assessment table slide (3, 8, 9, 10). */
export type TableRow = { cells: string[]; approved: boolean; tone?: "critical" | "warning" | "good" };

export type SlideContent = {
  number: number;
  key: string;
  layout: SlideSpec["layout"] | "table" | "gantt";
  title: string;
  isDraft: boolean; // true if any value is missing or unapproved
  values: SlideValue[]; // for "periods" layout: one per field and period
  periods: string[]; // for "periods" layout, oldest first
  chart?: { fields: string[] };
  /** For "table" slides (milestone 3 assessment slides). */
  table?: { columns: string[]; widths: number[]; rows: TableRow[]; footnote?: string; compact?: boolean }; // compact: up to 16 one-line rows
  /** For the "gantt" layout (slide 16, the 100-day roadmap). */
  gantt?: GanttContent;
  /** Speaker notes lines; when absent, notes are built from `values`. */
  notes?: string[];
};

type FieldRow = Profile["fields"][number];
type ApprovedFact = FieldRow["approved"][number];

function display(fact: ApprovedFact): string {
  return formatNumber(fact.valueNumber, fact.unit) ?? fact.valueText;
}

function toValue(row: FieldRow | undefined, fieldKey: string, fact: ApprovedFact | undefined): SlideValue {
  const label = getField(fieldKey)?.label ?? fieldKey;
  if (!fact) return { fieldKey, label, display: DRAFT, number: null, period: null, approved: false, sources: [] };
  const calc = fact.calculation as { formula?: string } | null;
  return {
    fieldKey,
    label,
    display: display(fact),
    number: fact.valueNumber === null ? null : Number(fact.valueNumber),
    period: fact.period,
    approved: true,
    sources: fact.evidence.map((e) => `${e.chunk.version.document.title}, ${e.chunk.locator}`),
    calculation: calc?.formula,
  };
}

/** The most recent approved fact: periods like FY2025 sort after FY2024; unperiodised facts come last. */
function latest(row: FieldRow | undefined): ApprovedFact | undefined {
  return [...(row?.approved ?? [])].sort((a, b) => (b.period ?? "").localeCompare(a.period ?? ""))[0];
}

function fillTitle(spec: SlideSpec, values: SlideValue[]): string {
  const byKey = new Map(values.filter((v) => v.approved).map((v) => [v.fieldKey, v]));
  const needed = [...spec.titleTemplate.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  if (!needed.every((k) => byKey.has(k))) return spec.fallbackTitle;
  return spec.titleTemplate.replace(/\{(\w+)\}/g, (_, k: string) => byKey.get(k)!.display);
}

export function buildDeckContent(profile: Profile): SlideContent[] {
  const rows = new Map(profile.fields.map((f) => [f.field.key, f]));

  return SLIDE_SPECS.map((spec) => {
    if (spec.layout === "periods") {
      const periods = [
        ...new Set(spec.fields.flatMap((k) => (rows.get(k)?.approved ?? []).map((f) => f.period).filter((p): p is string => !!p))),
      ].sort();
      const values: SlideValue[] = [];
      for (const k of spec.fields) {
        const row = rows.get(k);
        const forPeriods = periods.length ? periods : [null];
        forPeriods.forEach((p, i) => {
          const v = toValue(row, k, row?.approved.find((f) => f.period === p));
          // Growth has no value in the first year shown (there is no earlier year to compare with).
          if (!v.approved && k === "revenue_growth_pct" && i === 0 && p !== null) {
            values.push({ ...v, period: p, display: "n/a", approved: true });
          } else values.push({ ...v, period: p });
        });
      }
      // The title speaks about the latest period.
      const latestValues = spec.fields.map((k) => toValue(rows.get(k), k, latest(rows.get(k))));
      const hasAll = periods.length > 0 && values.every((v) => v.approved);
      return {
        number: spec.number,
        key: spec.key,
        layout: spec.layout,
        title: fillTitle(spec, latestValues),
        isDraft: !hasAll,
        values,
        periods,
        chart: spec.chart ? { fields: spec.chart.fields } : undefined,
      };
    }

    const values = spec.fields.map((k) => toValue(rows.get(k), k, latest(rows.get(k))));
    return {
      number: spec.number,
      key: spec.key,
      layout: spec.layout,
      title: fillTitle(spec, values),
      isDraft: values.some((v) => !v.approved),
      values,
      periods: [],
    };
  });
}
