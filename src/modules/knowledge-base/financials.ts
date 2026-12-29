import { db } from "@/lib/db";
import { requireAcquisitionAccessWithLevels } from "@/security/access";
import { ebitdaGap, ebitdaIfDevelopmentExpensed, round, type Calculation } from "@/modules/finance";
import { getField } from "@/modules/profile-fields/catalogue";
import { getProfile, type Profile } from "./profile";
import { comparableValue, formatNumber } from "./values";
import { STATEMENTS_VERSION } from "./financial-statements";

/**
 * The Financials tab (D-30): profit, cash and balance sheet side by side, built from the facts in the profile.
 * It stores nothing. Figures waiting for review are shown as such, and the two extra lines worked out here
 * use approved figures only.
 */
const GROUPS = [
  { title: "Profit", description: "Reported EBITDA is the headline. The sellers' adjusted figure and the one diligence supports sit beside it.", fields: ["revenue", "ebitda", "ebitda_margin_pct", "ebitda_supported_adjusted", "ebitda_sellers_adjusted", "ebitda_sellers_margin_pct", "profit_after_tax"] },
  { title: "Cash", description: "How much of EBITDA turns into cash, before tax, interest, loan repayments and dividends. The headline is after spending on development and equipment.", fields: ["cash_conversion_pct", "cash_conversion_before_pct", "operating_cash", "investment_spending", "cash_after_spending", "capitalised_development"] },
  { title: "Balance sheet", description: "Working capital is stock plus money owed by customers, less money owed to suppliers and deferred income (customers who paid in advance). A negative figure means customers fund the business.", fields: ["working_capital", "deferred_income", "net_cash", "cash_balance", "bank_loan", "net_assets"] },
];

type Row = Profile["fields"][number];
type FactRow = Row["approved"][number];

export type FinancialCell = {
  display: string;
  state: "approved" | "proposed" | "conflict" | "none";
  source: { versionId: string; label: string } | null;
};

function cellFor(row: Row, period: string): FinancialCell {
  const here = (f: FactRow) => f.period === period;
  const approved = row.approved.filter(here);
  const live = [...approved, ...row.proposed.filter(here)];
  if (live.length === 0) return { display: "-", state: "none", source: null };
  const shown = approved[0] ?? live[0];
  const chunk = shown.evidence[0]?.chunk;
  return {
    display: formatNumber(shown.valueNumber, shown.unit) ?? shown.valueText,
    state: new Set(live.map(comparableValue)).size > 1 ? "conflict" : approved.length ? "approved" : "proposed",
    source: chunk ? { versionId: chunk.versionId, label: `${chunk.version.document.title}, ${chunk.locator}` } : null,
  };
}

export async function getFinancials(actorId: string, acquisitionId: string) {
  const { levels } = await requireAcquisitionAccessWithLevels(actorId, acquisitionId);
  const profile = await getProfile(actorId, acquisitionId);
  const byKey = new Map(profile.fields.map((f) => [f.field.key, f]));
  const isYear = (p: string | null): p is string => !!p && /^FY\d{4}$/.test(p);
  const inTable = GROUPS.flatMap((g) => g.fields).map((k) => byKey.get(k)!);
  const periods = [...new Set(inTable.flatMap((r) => [...r.approved, ...r.proposed]).map((f) => f.period).filter(isYear))].sort();

  const groups = GROUPS.map((g) => ({
    title: g.title,
    description: g.description,
    rows: g.fields
      .map((k) => ({ key: k, label: getField(k)!.label, cells: periods.map((p) => cellFor(byKey.get(k)!, p)) }))
      .filter((r) => r.cells.some((c) => c.state !== "none")),
  })).filter((g) => g.rows.length > 0);

  const approved = (key: string, period: string) => {
    const f = byKey.get(key)!.approved.find((x) => x.period === period);
    return f?.valueNumber == null ? null : Number(f.valueNumber);
  };
  const notes: { period: string; text: string }[] = [];
  const say = (period: string, c: Calculation, text: (value: string) => string) => notes.push({ period, text: text(formatNumber(c.value, c.unit)!) });
  for (const p of periods) {
    const [reported, sellers, supported, development, workingCapital, deferred] = ["ebitda", "ebitda_sellers_adjusted", "ebitda_supported_adjusted", "capitalised_development", "working_capital", "deferred_income"].map((k) => approved(k, p));
    if (sellers !== null && supported !== null) {
      const gap = ebitdaGap(sellers, supported);
      if (gap.value) say(p, { ...gap, value: Math.abs(gap.value) }, (v) => `The sellers' adjusted EBITDA is ${v} ${gap.value! > 0 ? "above" : "below"} the figure diligence supports.`);
    }
    if (reported !== null && development) say(p, ebitdaIfDevelopmentExpensed(reported, development), (v) => `Reported EBITDA would be ${v} if development spending were charged as a cost. For information only: nothing has been adjusted.`);
    if (workingCapital !== null && deferred !== null) notes.push({ period: p, text: `Working capital without deferred income would be ${formatNumber(round(workingCapital + deferred, 0), "GBP")}.` });
  }

  // Checks made when the statements were read, from the latest successful reading of each document this person can see.
  const runs = await db.extractionRun.findMany({
    where: { acquisitionId, status: "SUCCEEDED", promptVersion: STATEMENTS_VERSION, version: { document: { confidentiality: { in: levels } } } },
    orderBy: { startedAt: "desc" },
    select: { versionId: true, aiNotedGaps: true, version: { select: { document: { select: { id: true, title: true } } } } },
  });
  const latest = [...new Map([...runs].reverse().map((r) => [r.version.document.id, r])).values()];
  const checks = latest.map((r) => ({
    versionId: r.versionId,
    title: r.version.document.title,
    items: ((r.aiNotedGaps ?? []) as { topic: string; note: string }[])
      // The comparison with the financial pack is made again below, because the pack may have been read later.
      .filter((n) => !/reported EBITDA/i.test(n.note))
      .map((n) => ({ topic: n.topic, note: n.note, ok: /: agrees$/.test(n.note) })),
  }));

  const ebitda = byKey.get("ebitda")!;
  const cash = byKey.get("operating_cash")!;
  const reportedCheck = periods.flatMap((p) => {
    const mine = [...cash.approved, ...cash.proposed].find((f) => f.period === p);
    const inputs = (mine?.calculation as { inputs?: { ebitda?: number } } | null)?.inputs;
    const others = [...ebitda.approved, ...ebitda.proposed].filter((f) => f.period === p && f.valueNumber !== null).map((f) => Number(f.valueNumber));
    if (inputs?.ebitda === undefined || others.length === 0) return [];
    const ok = others.every((v) => v === inputs.ebitda);
    return [{ topic: `${p} EBITDA`, note: `EBITDA in the cash flow = reported EBITDA in other documents: ${ok ? "agrees" : "DOES NOT agree, review before approving"}`, ok }];
  });

  return { periods, groups, notes, checks, reportedCheck };
}

export type Financials = Awaited<ReturnType<typeof getFinancials>>;
