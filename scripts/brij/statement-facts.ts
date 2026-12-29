/**
 * Answer key for workbook 06, worked out by hand from the workbook and not by the app's own code,
 * so a mistake in the app can't hide in its own answer key.
 */
const YEARS = ["FY2024", "FY2025", "FY2026"];
const row = (field: string, ...values: (number | null)[]) =>
  values.flatMap((value, i) => (value === null ? [] : [{ field, value, period: YEARS[i], page: null }]));

export const STATEMENT_FACTS = [
  ...row("cash_balance", 612_000, 781_400, 870_400),
  ...row("bank_loan", 480_000, 360_000, 240_000),
  ...row("deferred_income", 1_310_000, 1_400_000, 1_520_000),
  ...row("net_assets", 72_000, 406_400, 808_400),
  ...row("working_capital", -875_000, -920_000, -890_000),
  ...row("net_cash", 132_000, 421_400, 630_400),
  ...row("capitalised_development", null, 310_000, 420_000),
  ...row("operating_cash", null, 1_017_400, 1_118_000),
  ...row("investment_spending", null, 395_000, 510_000),
  ...row("cash_after_spending", null, 622_400, 608_000),
  ...row("cash_conversion_before_pct", null, 104.6, 97.4),
  ...row("cash_conversion_pct", null, 64, 53),
  ...row("profit_after_tax", null, 534_400, 652_000),
];
