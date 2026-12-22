import { readFileSync } from "node:fs";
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
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();

  // One file first, with a title, as before.
  await page.getByLabel("Document title").fill("Investment thesis");
  await page.getByLabel(/PDF, Word or Excel files/).setInputFiles(path.join(DOCS, "05-investment-thesis.docx"));
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText('Uploaded "Investment thesis".')).toBeVisible();

  // Then three at once, one of them a duplicate: the other two still go in, named after their files.
  await page.getByLabel(/PDF, Word or Excel files/).setInputFiles(["05-investment-thesis.docx", "06-dd-findings-notes.docx", "07-draft-spa-extract.docx"].map((f) => path.join(DOCS, f)));
  await expect(page.getByLabel("Document title")).toBeDisabled();
  await page.getByRole("button", { name: "Upload 3 files" }).click();
  await expect(page.getByText("2 of 3 files uploaded; 1 refused; 2 not read (see below).")).toBeVisible();
  const results = page.getByRole("list", { name: "Upload results" });
  await expect(results).toContainText('05-investment-thesis.docx: This file has already been uploaded as "Investment thesis".');
  await expect(results).toContainText('Uploaded "06-dd-findings-notes".');
  await expect(results).toContainText('Uploaded "07-draft-spa-extract".');
  // Atlas has no recorded fact answers for these two, so each says so; the documents are still stored.
  await expect(results).toContainText("Not read: No recorded AI answer exists for this document");
  await expect(page.getByText("07-draft-spa-extract.docx").first()).toBeVisible();
});

test("documents can be dragged onto the drop area and uploaded", async ({ page }) => {
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Drop");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  await expect(page.getByText("Or drag and drop files here")).toBeVisible();

  // Build the dragged files in the page, as the browser would when files come from File Explorer.
  const files = ["06-dd-findings-notes.docx", "07-draft-spa-extract.docx"].map((f) => ({
    name: f,
    data: readFileSync(path.join(DOCS, f)).toString("base64"),
  }));
  const dataTransfer = await page.evaluateHandle((list) => {
    const dt = new DataTransfer();
    for (const f of list) {
      const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
      dt.items.add(new File([bytes], f.name, { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
    }
    return dt;
  }, files);
  const dropArea = page.getByTestId("drop-area");
  await dropArea.dispatchEvent("dragover", { dataTransfer });
  await expect(page.getByText("Drop the files to add them")).toBeVisible();
  await dropArea.dispatchEvent("drop", { dataTransfer });

  await expect(page.getByText("2 files ready: press Upload")).toBeVisible();
  await page.getByRole("button", { name: "Upload 2 files" }).click();
  await expect(page.getByText("2 of 2 files uploaded; 2 not read (see below).")).toBeVisible();
  await expect(page.getByText("07-draft-spa-extract.docx").first()).toBeVisible();
});
