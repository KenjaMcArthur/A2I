import path from "node:path";
import { signIn } from "./helpers";
import { expect, test, type Page } from "@playwright/test";

const DOCS = path.join(process.cwd(), "test-data/project-brij/synthetic-documents");
const FILES = ["02-information-memorandum.pdf", "05-three-year-financial-pack.xlsx", "06-balance-sheet-and-cash-flow.xlsx", "09-financial-due-diligence.docx"];

async function approveAll(page: Page, acquisition: string, file: string) {
  await page.goto(acquisition + "/documents");
  await page.getByRole("listitem").filter({ hasText: file }).getByRole("link", { name: /^Review \d+ facts?$/ }).click();
  await page.getByRole("button", { name: "Tick all" }).click();
  await page.getByRole("button", { name: /^Approve \d+ ticked$/ }).click();
  await expect(page.getByRole("checkbox", { name: /for approval$/ })).toHaveCount(0);
}

test("the balance sheet and cash flow are read by code and reach the Financials tab and slide 5", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Brij Accounts");
  await page.getByLabel("Sector").fill("Retail Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const acquisition = page.url().replace(/\/documents.*$/, "");

  await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(FILES.map((f) => path.join(DOCS, f)));
  await page.getByRole("button", { name: "Upload 4 files" }).click();
  for (const f of FILES) await expect(page.getByRole("listitem").filter({ hasText: f }).getByRole("link", { name: /^Review \d+ facts?$/ })).toBeVisible();

  // Before anyone approves: figures are there, marked as proposed, and the three EBITDA figures don't conflict.
  await page.goto(acquisition + "/analysis?tab=financials");
  await expect(page.getByTestId("financial-working_capital")).toContainText("-£890,000");
  await expect(page.getByTestId("financial-working_capital").getByText("Proposed")).toHaveCount(3);
  for (const [key, value] of [["ebitda", "£1,148,000"], ["ebitda_sellers_adjusted", "£1,394,000"], ["ebitda_supported_adjusted", "£1,258,000"]]) {
    await expect(page.getByTestId(`financial-${key}`)).toContainText(value);
    await expect(page.getByTestId(`financial-${key}`)).not.toContainText("Conflict");
  }
  await expect(page.getByTestId("financial-checks")).toContainText(/All \d+ checks agree/);

  for (const f of FILES.slice(1)) await approveAll(page, acquisition, f);
  await page.goto(acquisition + "/analysis?tab=financials");
  await expect(page.getByTestId("financial-cash_conversion_pct")).toContainText("53%");
  await expect(page.getByTestId("financial-cash_conversion_pct").getByText("Proposed")).toHaveCount(0);
  await expect(page.getByTestId("financial-notes")).toContainText("£728,000");

  // Part 2: the due diligence report proposes adjustments; a person approves one and adds one by hand.
  await page.getByLabel("Document to read").selectOption({ label: "09-financial-due-diligence" });
  await page.getByRole("button", { name: "Propose adjustments" }).click();
  await expect(page.getByText("6 items proposed. Review each one.")).toBeVisible();
  await page.getByRole("button", { name: "Approve One-off legal costs" }).click();
  await expect(page.getByTestId("adjustment-total").first()).toContainText("£1,208,000");
  await expect(page.getByTestId("adjustment-total").first()).toContainText("£50,000 more than these items add up to");

  await page.getByRole("button", { name: "Add one by hand" }).click();
  const form = page.getByRole("form", { name: "Add an item by hand" });
  await form.getByLabel("Name").fill("Capitalised development");
  await form.getByLabel("Supported amount").fill("-420,000");
  await form.getByLabel("Reason").fill("Treat as a running cost");
  await form.getByLabel("Document it comes from").selectOption({ label: "09-financial-due-diligence" });
  await form.getByLabel(/Exact words/).fill("The Company capitalised some development cost");
  await form.getByRole("button", { name: "Add as a proposal" }).click();
  await expect(form.getByRole("alert")).toContainText("weren't found in that document");
  await expect(form.getByLabel("Name")).toHaveValue("Capitalised development");
  await form.getByLabel(/Exact words/).fill("The Company capitalised £420,000 of development cost in FY2026.");
  await form.getByRole("button", { name: "Add as a proposal" }).click();
  await expect(page.getByTestId("adjustment").filter({ hasText: "Added by hand" })).toContainText("-£420,000");

  await page.getByRole("navigation").getByRole("link", { name: "Presentation Studio" }).click();
  await expect(page.getByTestId("slide-5")).toContainText("Supported adjusted EBITDA");
  await expect(page.getByTestId("slide-5")).toContainText("£630,400");
});
