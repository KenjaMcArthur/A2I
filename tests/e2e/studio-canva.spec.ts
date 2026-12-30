import path from "node:path";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const PACK = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/03-financial-pack.xlsx");

test("a deck goes to Canva only once approved, without charts and with visible sources", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Canva");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");
  await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(PACK);
  await page.getByRole("button", { name: "Upload" }).click();
  await page.getByRole("listitem").filter({ hasText: "03-financial-pack.xlsx" }).getByRole("link", { name: /^Review \d+ facts?$/ }).click();
  await page.getByRole("button", { name: "Tick all" }).click();
  await page.getByRole("button", { name: /^Approve \d+ ticked$/ }).click();
  await expect(page.getByTestId("fact-revenue").first()).toContainText("Approved by");

  // Keep only slide 5, which is now fully approved. Until the deck is approved, there is nothing to download for Canva.
  await page.goto(`${base}/presentation`);
  for (const section of ["Acquisition overview", "Assessment", "Strategy", "Operational plan", "Growth", "Decisions"]) {
    await page.getByRole("button", { name: `Leave out all of ${section}` }).click();
    await expect(page.getByRole("button", { name: `Leave out all of ${section}` })).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Include slide 5" }).click();
  await expect(page.getByText("1 of 27 slides go into exports.")).toBeVisible();
  await expect(page.getByText("Available once the Portfolio Director has approved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download for Canva" })).toHaveCount(0);

  await page.goto(`${base}/team`);
  await page.getByLabel("Person", { exact: true }).selectOption({ label: "Sam Patel (portfolio.director@northbridge.example)" });
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Portfolio Director" });
  await page.getByRole("button", { name: "Add to team" }).click();
  await expect(page.getByText("Added Sam Patel as Portfolio Director.")).toBeVisible();
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await signIn(page, "portfolio.director@northbridge.example");
  await page.goto(`${base}/presentation`);
  await page.getByRole("button", { name: "Approve this version" }).click();
  await expect(page.getByText("Approved version 1", { exact: true })).toBeVisible();

  await page.getByLabel(/This deal holds synthetic data only/).check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download for Canva" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("Project-Atlas-Canva-deck-for-canva.pptx");
  const zip = await JSZip.loadAsync(await readFile(await file.path()));
  expect(Object.keys(zip.files).filter((n) => n.includes("charts/chart"))).toEqual([]);
  expect(await zip.file("ppt/slides/slide2.xml")!.async("string")).toContain("Sources and notes");
});
