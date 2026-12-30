import path from "node:path";
import { signIn } from "./helpers";
import { expect, test } from "@playwright/test";

const PACK = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/03-financial-pack.xlsx");

test("the Excel financial pack is read by code, approved by a person, and appears in the deck", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Finance");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();

  await page.getByLabel("Document title").fill("Financial pack");
  await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(PACK);
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText("03-financial-pack.xlsx · 523 rows")).toBeVisible();

  // Spreadsheets are read by code as soon as they're uploaded; no AI is used.
  await page.getByRole("listitem").filter({ hasText: "03-financial-pack.xlsx" }).getByRole("link", { name: /^Review \d+ facts?$/ }).click();
  await expect(page.getByText(/No AI was used/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Checks by code" })).toBeVisible();
  await expect(page.getByText(/Revenue lines = total revenue: adds up/).first()).toBeVisible();

  const grr = page.getByTestId("fact-grr_pct");
  await expect(grr).toContainText("92%");
  await expect(grr.getByTestId("calculation")).toContainText("sum(min(start ARR, end ARR))");
  await expect(grr).toContainText("Calculated by the financial engine");
  await grr.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(grr).toContainText("Approved by");

  const gp = page.getByTestId("fact-gross_profit").filter({ hasText: "FY2025" });
  await gp.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(gp).toContainText("Approved by");

  await page.getByRole("link", { name: "Acquisition Overview" }).click();
  await page.getByRole("navigation", { name: "Overview sections" }).getByRole("link", { name: "Summary" }).click();
  await expect(page.getByTestId("profile-grr_pct")).toContainText("92%");
  await expect(page.getByTestId("profile-gross_profit")).toContainText("£3,796,000");
  await expect(page.getByTestId("profile-gross_profit").getByRole("link", { name: "P&L!A12:D12" })).toBeVisible();

  // Presentation Studio: approved values appear, everything else is marked draft; the deck downloads.
  await page.getByRole("navigation").getByRole("link", { name: "Presentation Studio" }).click();
  await expect(page.getByTestId("slide-6")).toContainText("92%");
  await expect(page.getByTestId("slide-6")).toContainText("Draft: data pending");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PowerPoint" }).click();
  expect((await download).suggestedFilename()).toBe("Project-Atlas-Finance-executive-deck.pptx");
});
