import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { readPptx } from "../../src/modules/presentation/read-pptx";
import { openExports, openStudio, signIn } from "./helpers";

const PACK = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/03-financial-pack.xlsx");

test("words, figures, boxes, layout and order are worked on in the Studio and reach PowerPoint", async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Words");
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

  const s5 = await openStudio(page, base, 5);
  const about = s5.getByRole("list", { name: "About this slide" });
  await expect(s5).toContainText("£5,200,000");

  // 1. A takeaway with a figure nobody approved is flagged; the approved one is fine.
  await s5.getByRole("button", { name: "Add a takeaway" }).click();
  const takeaway = s5.getByLabel("Takeaway for slide 5");
  await takeaway.fill("Revenue should reach £6m");
  await takeaway.press("Enter");
  await expect(about).toContainText("£6m isn't an approved figure on this slide.");
  await takeaway.fill("Revenue reached £5.2m");
  await takeaway.press("Enter");
  await expect(about).toHaveCount(0);

  // 2. A commentary box: type in it, insert an approved figure, and move it with the keyboard.
  await s5.getByRole("button", { name: "Add commentary" }).click();
  const box = s5.getByLabel("Commentary 1 on slide 5");
  await box.fill("Profit was");
  await s5.getByText("Insert an approved figure").click();
  await s5.getByRole("button", { name: "Insert Reported EBITDA, FY2025" }).click();
  await expect(box).toHaveValue("Profit was {Reported EBITDA, FY2025}"); // the name while typing
  await s5.getByLabel("Speaker notes for slide 5").fill("Open with growth.");
  await expect(box).toHaveValue("Profit was £936,000"); // the figure once you move on
  await expect(s5.getByLabel("Layout")).toHaveValue("below");
  const left = () => box.evaluate((e) => e.getBoundingClientRect().left);
  const before = await left();
  await s5.getByRole("button", { name: "Move commentary 1" }).press("ArrowRight");
  await expect.poll(left).toBeGreaterThan(before);
  const handle = (await s5.getByRole("button", { name: "Move commentary 1" }).boundingBox())!;
  await page.mouse.move(handle.x + 10, handle.y + 10);
  await page.mouse.down();
  await page.mouse.move(handle.x + 130, handle.y + 10, { steps: 4 });
  await page.mouse.up();
  await expect(s5.getByText("Commentary box moved.")).toBeVisible();
  const dragged = await left();
  expect(dragged).toBeGreaterThan(before + 100);
  await page.screenshot({ path: "test-results/studio-words.png" });

  // 3. A figure is locked; clicking it says where it comes from.
  await s5.getByRole("cell", { name: "£5,200,000" }).click();
  await expect(s5.getByText("Locked: Revenue, FY2025, £5,200,000.")).toBeVisible();

  // 4. Move the slide up twice; it's still there, with its words, after a reload.
  const outline = page.getByRole("list", { name: "Outline" });
  await outline.getByRole("button", { name: "Move slide 5 up" }).click();
  await expect(outline.getByRole("button", { name: "Use the standard order" })).toBeVisible();
  const order = async () => (await outline.locator("button > span:last-child").allInnerTexts()).map((t) => parseInt(t, 10));
  // Dragging does the same: slide 3 onto slide 2, then back.
  const tile = (n: number) => outline.getByRole("button", { name: new RegExp(`^${n}\\. `) });
  await tile(3).dragTo(tile(2));
  await expect.poll(async () => (await order()).slice(0, 5)).toEqual([1, 3, 2, 5, 4]);
  await tile(2).dragTo(tile(3));
  await expect.poll(async () => (await order()).slice(0, 5)).toEqual([1, 2, 3, 5, 4]);
  await page.reload();
  await expect.poll(async () => (await order()).slice(0, 5)).toEqual([1, 2, 3, 5, 4]);
  await expect(box).toHaveValue("Profit was £936,000");
  expect(Math.abs((await left()) - dragged)).toBeLessThan(3);

  // 5. Present full screen, move on and leave.
  await s5.getByRole("button", { name: "Present" }).click();
  await expect(page.getByRole("dialog", { name: "Presenting slide 5, 4 of 27" })).toContainText("Profit was £936,000");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Presenting slide 4, 5 of 27" })).toBeVisible();
  await page.screenshot({ path: "test-results/studio-present.png" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // 6. Everything is in the PowerPoint file, in the new order.
  await openExports(page);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PowerPoint" }).click();
  const { slides } = await readPptx(await readFile(await (await download).path()));
  expect(slides.slice(0, 5).map((s) => s.number)).toEqual([1, 2, 3, 5, 4]);
  expect(slides[3].texts.map((t) => t.text)).toEqual(expect.arrayContaining(["Revenue reached £5.2m", "Profit was £936,000"]));
  await expect(page.getByRole("list", { name: "Words people wrote" })).toBeHidden();
  await page.getByText("Read the words people wrote (3)").click();
  await expect(page.getByRole("list", { name: "Words people wrote" })).toContainText("Open with growth.");
});
