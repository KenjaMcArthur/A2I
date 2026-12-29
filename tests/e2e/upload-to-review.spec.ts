import path from "node:path";
import { signIn } from "./helpers";
import { expect, test } from "@playwright/test";

const DOCS = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");

test("a new acquisition opens on Documents; uploads are read straight away and lead into review", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Guided");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();

  // 1. The next step after creating an acquisition is uploading its documents.
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  await expect(page.getByText(/No documents yet\. Upload everything you have/)).toBeVisible();

  await expect(page.getByRole("heading", { name: "Upload documents", exact: true })).toBeVisible();

  // 2. Upload three at once. Each is read straight away: no "Extract facts" press per document.
  await page
    .getByLabel(/PDF, Word or Excel files/)
    .setInputFiles(["02-information-memorandum.pdf", "03-financial-pack.xlsx", "06-dd-findings-notes.docx"].map((f) => path.join(DOCS, f)));
  await page.getByRole("button", { name: "Upload 3 files" }).click();
  await expect(page.getByText("3 of 3 files uploaded; 1 not read (see below).")).toBeVisible();
  const results = page.getByRole("list", { name: "Upload results" });
  await expect(results).toContainText(/Uploaded "02-information-memorandum"\. \d+ facts to review\./);
  await expect(results).toContainText(/Uploaded "03-financial-pack"\. \d+ facts to review\./);

  // 3. The page says what to do next, and each document shows how many facts wait for review.
  const next = page.locator("section").filter({ has: page.getByRole("heading", { name: "Next steps" }) });
  await expect(next).toContainText(/facts are waiting for your review in 2 documents/);

  // With documents in place, the library sits on the left, with next steps and "Upload more documents" on its right.
  const box = async (heading: string) =>
    (await page.locator("section").filter({ has: page.getByRole("heading", { name: heading, exact: true }) }).boundingBox())!;
  const [library, nextSteps, uploadMore] = [await box("Document library"), await box("Next steps"), await box("Upload more documents")];
  expect(nextSteps.x).toBeGreaterThanOrEqual(library.x + library.width);
  expect(Math.abs(nextSteps.y - library.y)).toBeLessThan(2);
  expect(uploadMore.x).toBe(nextSteps.x);
  expect(uploadMore.y).toBeGreaterThanOrEqual(nextSteps.y + nextSteps.height);

  // A document with no recorded AI answer isn't offered for reading again: it would only fail again.
  await expect(next).toContainText("1 document has no recorded AI answer for facts");
  await expect(next.getByRole("button", { name: "Read this document" })).toHaveCount(0);
  const im = page.getByRole("listitem").filter({ hasText: "02-information-memorandum.pdf" });
  await expect(im.getByText(/^\d+ to review$/)).toBeVisible();

  await expect(page.getByRole("listitem").filter({ hasText: "06-dd-findings-notes.docx" })).toContainText("No recorded answer for facts");

  // 4. Review the financial pack; while facts remain, the next document is named.
  await page.getByRole("listitem").filter({ hasText: "03-financial-pack.xlsx" }).getByRole("link", { name: /^Review \d+ facts?$/ }).click();
  await expect(page.getByText(/^After this one:/)).toContainText("02-information-memorandum");

  // Tick the routine facts and approve them together; each is recorded under the reviewer's name.
  const batch = page.getByRole("form", { name: "Approve ticked facts" });
  await batch.getByRole("button", { name: "Tick all" }).click();
  await batch.getByRole("button", { name: /^Approve \d+ ticked$/ }).click();
  await expect(batch.getByRole("status")).toContainText(/^Approved \d+ facts?\.$/);

  // Approve anything left one at a time (a test shortcut), then the page offers the next document.
  const approve = page.getByRole("button", { name: "Approve", exact: true });
  for (let left = await approve.count(); left > 0; left--) {
    await approve.first().click();
    await expect(approve).toHaveCount(left - 1);
  }
  await expect(page.getByText("Every fact in this document has been reviewed.")).toBeVisible();
  await page.getByRole("link", { name: /^Next: 02-information-memorandum \(\d+ to review\)/ }).click();
  await expect(page.getByRole("heading", { name: "02-information-memorandum" })).toBeVisible();
});
