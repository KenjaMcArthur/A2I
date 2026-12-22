import path from "node:path";
import { signIn } from "./helpers";
import { expect, test } from "@playwright/test";

const DOCS = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");

test("several documents can be uploaded at once; each is checked on its own", async ({ page }) => {
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Batch");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Acquisition Overview" })).toBeVisible();
  await page.getByRole("link", { name: "Go to documents" }).click();

  // One file first, with a title, as before.
  await page.getByLabel("Document title").fill("Investment thesis");
  await page.getByLabel(/PDF, Word or Excel files/).setInputFiles(path.join(DOCS, "05-investment-thesis.docx"));
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText('Uploaded "Investment thesis".')).toBeVisible();

  // Then three at once, one of them a duplicate: the other two still go in, named after their files.
  await page.getByLabel(/PDF, Word or Excel files/).setInputFiles(["05-investment-thesis.docx", "06-dd-findings-notes.docx", "07-draft-spa-extract.docx"].map((f) => path.join(DOCS, f)));
  await expect(page.getByLabel("Document title")).toBeDisabled();
  await page.getByRole("button", { name: "Upload 3 files" }).click();
  await expect(page.getByText("2 of 3 files uploaded; 1 refused (see below).")).toBeVisible();
  const results = page.getByRole("list", { name: "Upload results" });
  await expect(results).toContainText('05-investment-thesis.docx: This file has already been uploaded as "Investment thesis".');
  await expect(results).toContainText('Uploaded "06-dd-findings-notes".');
  await expect(results).toContainText('Uploaded "07-draft-spa-extract".');
  await expect(page.getByText("07-draft-spa-extract.docx").first()).toBeVisible();
});
