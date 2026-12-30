import path from "node:path";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const PACK = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/03-financial-pack.xlsx");

test("the original opens and is logged, and one document can be deleted after a warning", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Storage");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const documents = page.url();
  await page.getByLabel("Document title").fill("Financial pack");
  await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(PACK);
  await page.getByRole("button", { name: "Upload" }).click();
  const review = page.getByRole("listitem").filter({ hasText: "03-financial-pack.xlsx" }).getByRole("link", { name: /^Review \d+ facts?$/ });
  await expect(review).toBeVisible();

  // The page has shown the link, but nobody has opened anything: the log is empty.
  await page.getByRole("link", { name: "See who opened which document" }).click();
  await expect(page.getByText("Nobody has opened a document yet.")).toBeVisible();
  await page.goto(documents);

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Open the original of Financial pack" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("03-financial-pack.xlsx");
  expect((await readFile(await file.path())).equals(await readFile(PACK))).toBe(true);
  await review.click();
  await expect(page.getByText(/No AI was used/)).toBeVisible();

  await page.goto(`${documents}/access`);
  const log = page.getByRole("table", { name: "Document access log" });
  await expect(log.getByRole("row").filter({ hasText: "Alex Morgan" })).toHaveCount(2);
  await expect(log).toContainText("Opened the original file");
  await expect(log).toContainText("Read the text");
  await page.screenshot({ path: "test-results/access-log.png" });

  await page.goto(documents);
  await page.screenshot({ path: "test-results/library.png", fullPage: true });
  await page.getByRole("link", { name: "Delete Financial pack" }).click();
  await expect(page.getByRole("list", { name: "What will be deleted" })).toContainText("Facts:");
  await page.screenshot({ path: "test-results/delete-doc.png" });
  const button = page.getByRole("button", { name: "Delete permanently" });
  await expect(button).toBeDisabled();
  await page.getByLabel(/To confirm, type the document title/).fill("Financial pack");
  await button.click();
  await expect(page.getByText("No documents yet.")).toBeVisible();

  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Document storage" })).toBeVisible();
  await expect(page.getByText("If the key and your copy are both lost")).toBeVisible();
  await page.screenshot({ path: "test-results/settings.png" });
});
