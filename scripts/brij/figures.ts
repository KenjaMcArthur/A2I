/**
 * The canonical Project Brij numbers. Every document and the fact sheet read from here, so they can't drift apart.
 * Target: Tarnbrook Retail Systems Ltd (fictional). Financial years end on 30 June.
 */
import { grossRevenueRetention, logoChurn, netRevenueRetention, scheduleTotals, topCustomerConcentration, type CustomerRow } from "../../src/modules/finance";

export const YEARS = ["FY2024", "FY2025", "FY2026"] as const;

/** Key, label, then one figure per year. These are the rows A2IK's financial template reads. */
export const PNL: [string, string, number, number, number][] = [
  ["revenue_recurring", "Recurring software subscriptions and support", 4_692_000, 5_236_000, 5_904_000],
  ["revenue_payments", "Card payment commission (usage based)", 276_000, 374_000, 492_000],
  ["revenue_hardware", "Hardware resale (tills, scales, printers)", 1_173_000, 1_047_200, 984_000],
  ["revenue_services", "Installation, training and services", 759_000, 822_800, 820_000],
  ["revenue", "Total revenue", 6_900_000, 7_480_000, 8_200_000],
  ["cost_of_sales", "Cost of sales", 2_691_000, 2_805_000, 2_952_000],
  ["gross_profit", "Gross profit", 4_209_000, 4_675_000, 5_248_000],
  ["operating_expenses", "Operating expenses (excluding depreciation and amortisation)", 3_450_000, 3_702_600, 4_100_000],
  ["ebitda", "EBITDA", 759_000, 972_400, 1_148_000],
];

/** Below EBITDA: FY2025 and FY2026. */
export const BELOW_EBITDA = { da: [290_000, 340_000], interest: [38_000, 31_000], tax: [110_000, 125_000] };

export const BALANCE: [string, number, number, number][] = [
  ["Fixed assets and capitalised development", 905_000, 1_010_000, 1_180_000],
  ["Hardware stock", 160_000, 170_000, 205_000],
  ["Trade and other receivables", 980_000, 1_040_000, 1_185_000],
  ["Cash", 612_000, 781_400, 870_400],
  ["Trade payables and accruals", -705_000, -730_000, -760_000],
  ["Deferred income", -1_310_000, -1_400_000, -1_520_000],
  ["Corporation tax payable", -90_000, -105_000, -112_000],
  ["Bank loan", -480_000, -360_000, -240_000],
];
export const EQUITY = [72_000, 406_400, 808_400];

export const CASH_FLOW: [string, number, number][] = [
  ["EBITDA", 972_400, 1_148_000],
  ["Increase in receivables", -60_000, -145_000],
  ["Increase in hardware stock", -10_000, -35_000],
  ["Increase in payables", 25_000, 30_000],
  ["Increase in deferred income", 90_000, 120_000],
  ["Corporation tax paid", -95_000, -118_000],
  ["Capitalised development", -310_000, -420_000],
  ["Other capital expenditure", -85_000, -90_000],
  ["Bank loan repaid", -120_000, -120_000],
  ["Interest paid", -38_000, -31_000],
  ["Dividends paid", -200_000, -250_000],
];

export const MONTHS = ["Jul 2026", "Aug 2026", "Sep 2026", "Oct 2026", "Nov 2026", "Dec 2026", "Jan 2027", "Feb 2027", "Mar 2027", "Apr 2027", "May 2027", "Jun 2027"];
export const BUDGET_REVENUE = [720_000, 725_000, 740_000, 755_000, 760_000, 790_000, 750_000, 745_000, 755_000, 755_000, 760_000, 765_000];
export const BUDGET_EBITDA = [105_000, 108_000, 112_000, 117_000, 118_000, 125_000, 126_000, 124_000, 126_000, 126_000, 127_000, 129_200];
export const ACTUAL_REVENUE = [712_000, 708_000, 719_000, 722_000, 729_000];
export const ACTUAL_EBITDA = [98_000, 94_000, 90_000, 84_000, 86_000];

/** Seller's adjustments to FY2026 EBITDA, and how much of each financial due diligence accepts. */
export const ADJUSTMENTS: [string, number, number, string][] = [
  ["Founder pay above market rate", 96_000, 50_000, "Replacement cost for two directors is higher than the sellers assume"],
  ["One-off legal costs", 60_000, 60_000, "Supported by invoices"],
  ["Cloud migration costs treated as one-off", 90_000, 0, "Migration will continue for years, so this is a running cost"],
];

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const SELLER_EBITDA = 1_148_000 + sum(ADJUSTMENTS.map((a) => a[1])); // 1,394,000
export const DD_EBITDA = 1_148_000 + sum(ADJUSTMENTS.map((a) => a[2])); // 1,258,000

export const HEADCOUNT: [string, number][] = [
  ["Leadership", 3], ["Product and engineering", 24], ["Customer support", 19], ["Installation and field service", 13], ["Sales and marketing", 9], ["Finance and administration", 6],
];

export type Customer = CustomerRow & { name: string; platform: "Cloud" | "Classic"; segment: string };

/** Small deterministic random number generator (mulberry32), so the data is identical every time. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Split a total into n positive parts in steps of 10, proportional to weights. */
function split(total: number, weights: number[]): number[] {
  const all = sum(weights);
  const parts = weights.map((w) => Math.max(10, Math.round((total * w) / all / 10) * 10));
  parts[parts.indexOf(Math.max(...parts))] += total - sum(parts);
  if (parts.some((p) => p <= 0)) throw new Error("split produced a non-positive part");
  return parts;
}

/**
 * 628 customers at 30 June 2025, 46 lost and 58 won, so 640 at 30 June 2026.
 * ARR: 5,500,000 - 421,000 lost - 184,000 reductions + 660,000 upsell + 565,000 new = 6,120,000.
 */
export function buildCustomers(): Customer[] {
  const random = seeded(20260630);
  const weights = (n: number, spread: number) => Array.from({ length: n }, () => Math.exp(random() * spread));
  const rows: { name: string; arrStart: number; arrEnd: number }[] = [
    { name: "Greenholt Farm Shops", arrStart: 396_000, arrEnd: 412_000 },
    { name: "Penhallow Convenience Group", arrStart: 284_000, arrEnd: 298_000 },
    { name: "Oakmere Food Halls", arrStart: 230_000, arrEnd: 241_000 },
    { name: "Brindle & Crumb Bakeries", arrStart: 181_000, arrEnd: 187_000 },
    { name: "Wrenfield Off-Licences", arrStart: 163_000, arrEnd: 163_000 },
    { name: "Fennel & Rye Food Halls", arrStart: 148_000, arrEnd: 0 },
  ];
  const staying = split(3_825_000, weights(577, 2.4)).map((arr) => ({ name: "", arrStart: arr, arrEnd: arr }));
  const cuts = split(184_000, staying.slice(0, 120).map((r) => r.arrStart));
  cuts.forEach((c, i) => (staying[i].arrEnd -= c));
  split(613_000, weights(180, 1)).forEach((u, i) => (staying[120 + i].arrEnd += u));
  const lost = split(273_000, weights(45, 1.5)).map((arr) => ({ name: "", arrStart: arr, arrEnd: 0 }));
  const won = split(565_000, weights(58, 1.5)).map((arr) => ({ name: "", arrStart: 0, arrEnd: arr }));
  const mixed = [...staying, ...lost].map((r) => ({ r, k: random() })).sort((a, b) => a.k - b.k).map((x) => x.r);
  const all = [...rows, ...mixed, ...won];

  // 243 existing customers (38%) are still on the older Classic product, with about 32% of ARR.
  const candidates = all.filter((r) => !r.name && r.arrStart > 0 && r.arrEnd > 0);
  const classic = new Set(candidates.slice(0, 243));
  const target = 1_958_400;
  let total = sum([...classic].map((r) => r.arrEnd));
  for (let i = 0; i < 20_000 && Math.abs(total - target) > 500; i++) {
    const out = candidates[Math.floor(random() * candidates.length)];
    const into = candidates[Math.floor(random() * candidates.length)];
    if (!classic.has(out) || classic.has(into)) continue;
    const next = total - out.arrEnd + into.arrEnd;
    if (Math.abs(next - target) >= Math.abs(total - target)) continue;
    classic.delete(out);
    classic.add(into);
    total = next;
  }

  const customers = all.map((r, i): Customer => {
    const size = Math.max(r.arrStart, r.arrEnd);
    return { ...r, customerId: `BRJ-${String(i + 1).padStart(4, "0")}`, platform: classic.has(r) ? "Classic" : "Cloud", segment: size >= 40_000 ? "Group" : size >= 12_000 ? "Multi-site" : "Independent" };
  });
  const got = { grr: grossRevenueRetention(customers).value, nrr: netRevenueRetention(customers).value, churn: logoChurn(customers).value, top5: topCustomerConcentration(customers).value, ...scheduleTotals(customers), classicShare: Math.round((total / 6_120_000) * 1000) / 10 };
  const want = { grr: 89, nrr: 101, churn: 7.3, top5: 21.3, arrStart: 5_500_000, arrEnd: 6_120_000, customersAtStart: 628, customersAtEnd: 640, newCustomers: 58, classicShare: 32 };
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`Customer schedule misses its targets: ${JSON.stringify(got)}`);
  return customers;
}

/** Stop if any statement doesn't add up. */
export function checkFigures() {
  const must = (ok: boolean, what: string) => {
    if (!ok) throw new Error(`Figures don't add up: ${what}`);
  };
  const line = (key: string) => PNL.find((r) => r[0] === key)!.slice(2) as number[];
  YEARS.forEach((y, i) => {
    must(sum(PNL.filter((r) => r[0].startsWith("revenue_")).map((r) => r[2 + i] as number)) === line("revenue")[i], `${y} revenue`);
    must(line("revenue")[i] - line("cost_of_sales")[i] === line("gross_profit")[i], `${y} gross profit`);
    must(line("gross_profit")[i] - line("operating_expenses")[i] === line("ebitda")[i], `${y} EBITDA`);
    must(sum(BALANCE.map((r) => r[1 + i] as number)) === EQUITY[i], `${y} balance sheet`);
  });
  [0, 1].forEach((i) => {
    const cash = BALANCE[3].slice(1) as number[];
    must(cash[i] + sum(CASH_FLOW.map((r) => r[1 + i] as number)) === cash[i + 1], `cash flow ${YEARS[i + 1]}`);
    const profit = line("ebitda")[i + 1] - BELOW_EBITDA.da[i] - BELOW_EBITDA.interest[i] - BELOW_EBITDA.tax[i];
    const dividends = CASH_FLOW.at(-1)!.slice(1)[i] as number; // negative
    must(EQUITY[i] + profit + dividends === EQUITY[i + 1], `equity ${YEARS[i + 1]}`);
  });
  must(sum(BUDGET_REVENUE) === 9_020_000 && sum(BUDGET_EBITDA) === 1_443_200, "FY2027 budget");
  must(SELLER_EBITDA === 1_394_000 && DD_EBITDA === 1_258_000, "EBITDA adjustments");
  must(sum(HEADCOUNT.map((h) => h[1])) === 74, "headcount");
}
