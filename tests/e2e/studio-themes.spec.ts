import { readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { expect, test } from "@playwright/test";
import { sampleTemplate } from "../support/sample-template";
import { openExports, signIn } from "./helpers";

const PACK = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/03-financial-pack.xlsx");

test("the Studio opens on the theme choice; an uploaded template is previewed, used on screen and in the file", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Themes");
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

  // 1. The theme choice comes first. A file with macros is refused with a plain reason.
  await page.getByRole("navigation").getByRole("link", { name: "Presentation Studio" }).click();
  await expect(page.getByRole("heading", { name: "Choose a theme" })).toBeVisible();
  const file = page.getByLabel(/PowerPoint template/);
  const mayUse = page.getByLabel(/I own this template or it is free to use/);
  await file.setInputFiles({ name: "Macros.potx", mimeType: "application/octet-stream", buffer: await sampleTemplate({ extraParts: { "ppt/vbaProject.bin": "x" } }) });
  await mayUse.check();
  await page.getByRole("button", { name: "Upload and preview" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This file holds macros" })).toBeVisible();

  // 2. A good template is read and previewed, but not used until I say so.
  await file.setInputFiles({ name: "Northbridge.potx", mimeType: "application/octet-stream", buffer: await sampleTemplate({ complete: true }) });
  await mayUse.check();
  await page.getByRole("button", { name: "Upload and preview" }).click();
  const mine = page.getByRole("list", { name: "Your templates" }).getByRole("listitem", { name: "Northbridge" });
  await expect(mine).toContainText("Fonts: Georgia for titles, Verdana for text");
  await expect(mine.getByLabel("Layouts A2IK will use")).toContainText("Tables");
  await expect(mine.getByLabel("Layouts A2IK will use")).toContainText("Title and Content");
  await page.screenshot({ path: "test-results/theme-choice.png", fullPage: true });
  await mine.getByRole("button", { name: "Use this template" }).click();

  // 3. The slides open in that theme, with the template's logo.
  await expect(page.getByRole("heading", { name: "Presentation Studio" })).toBeVisible();
  await expect(page.getByText("Theme: Northbridge")).toBeVisible();
  await expect(page.getByRole("listitem", { name: "Cover" })).toContainText("Project Atlas Themes");
  await page.getByRole("list", { name: "Outline" }).getByRole("button", { name: /^5\. / }).click();
  const s5 = page.getByTestId("slide-5");
  await expect(s5).toContainText("£5,200,000");
  await expect.poll(() => s5.locator("img").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(1);
  await s5.getByRole("button", { name: "Next slide" }).click();
  await expect(page.getByTestId("slide-6")).toBeVisible();
  await page.getByRole("button", { name: "Previous slide" }).click();
  await page.screenshot({ path: "test-results/studio-template.png" });

  // 4. The PowerPoint file sits inside the template.
  await openExports(page);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PowerPoint" }).click();
  const zip = await JSZip.loadAsync(await readFile(await (await download).path()));
  expect(await zip.file("ppt/theme/theme1.xml")!.async("string")).toContain("Northbridge");
  expect(await zip.file("ppt/slides/slide6.xml")!.async("string")).toContain("£5,200,000");

  // 5. Another theme changes the look and none of the figures.
  await page.getByRole("link", { name: "Change theme" }).click();
  await expect(mine).toContainText("In use");
  await page.getByRole("button", { name: "Use Boardroom blue" }).click();
  await expect(page.getByText("Theme: Boardroom blue")).toBeVisible();
  await page.goto(`${base}/presentation?slide=5`);
  await expect(page.getByTestId("slide-5")).toBeVisible();
  await expect(page.getByTestId("slide-5")).toContainText("£5,200,000");
  await expect(page.getByTestId("slide-5").locator("img")).toHaveCount(0);
  await page.screenshot({ path: "test-results/studio-boardroom.png" });
});
